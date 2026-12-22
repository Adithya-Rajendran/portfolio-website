# Independent cvc5 replay, model checks and a compressed archive of proof derivations.
from __future__ import annotations

import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if (ROOT / ".tools").is_dir():
    sys.path.insert(0, str(ROOT / ".tools"))
import cvc5

SEGMENT = b"""(set-logic QF_SLIA)
(declare-const segment String)
(assert (not (str.contains segment "/")))
; unsat  Verify the literal replacement on any slash-free component
(push 1)
(assert (not (= (str.replace (str.++ "/" segment "/") "//" "/") (ite (= segment "") "/" (str.++ "/" segment "/")))))
(check-sat)
(pop 1)
(exit)
"""
ALLOWED = {"set-logic", "declare-fun", "define-fun", "push", "assert", "check-sat", "pop", "exit"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def add(archive, name, data):
    entry = zipfile.ZipInfo(name, (2000, 1, 1, 0, 0, 0))
    entry.compress_type = zipfile.ZIP_DEFLATED
    archive.writestr(entry, data)


def check(name, data, expected, archive):
    text = data.decode("utf-8")
    tests = re.findall(r"^; (sat|unsat)  (.+)$", text, flags=re.M)
    require(tests and tests == expected, "Mismatch between assertions and report for " + name)
    manager = cvc5.TermManager()
    solver = cvc5.Solver(manager)
    for option in ("incremental", "produce-proofs", "check-proofs", "check-models"):
        solver.setOption(option, "true")
    granularity = "dsl-rewrite" if name == "literal-segment" else "dsl-rewrite-strict"
    solver.setOption("proof-granularity", granularity)
    solver.setOption("tlimit-per", "20000")
    parser = cvc5.InputParser(solver)
    parser.setStringInput(cvc5.InputLanguage.SMT_LIB_2_6, text, name)
    results = []
    closed = False
    while True:
        command = parser.nextCommand()
        if command.isNull():
            break
        kind = command.getCommandName()
        require(not closed and kind in ALLOWED, "Unexpected SMT command " + kind)
        reply = command.invoke(solver, parser.getSymbolManager()).strip()
        if kind != "check-sat":
            require(not reply, name + "  " + reply)
            closed = kind == "exit"
            continue
        index = len(results)
        require(index < len(tests), "Extra query in " + name)
        status, title = tests[index]
        require(reply == status, f"{name} / {title} expected {status}, got {reply}")
        info = {"name": title, "status": reply}
        if status == "unsat":
            roots = solver.getProof()
            require(len(roots) == 1, "Missing cvc5 derivation for " + title)
            proof = solver.proofToString(roots[0])
            require(bool(proof), "Empty proof for " + title)
            path = f"{name}/{index + 1:03d}.cpc"
            rules = re.findall(rb":rule ([A-Za-z0-9_-]+)", proof)
            explicit = sorted({r.decode() for r in rules if b"trust" in r.lower() or b"hole" in r.lower()})
            require(rules and not explicit, f"Unexpanded CPC proof rule for {name} / {title}: {explicit}")
            info.update({"file": path, "sha256": digest(proof), "steps": len(rules), "explicitTrustRules": explicit})
            add(archive, path, proof)
        results.append(info)
    require(closed and len(results) == len(tests), "Incomplete verification for " + name)
    add(archive, name + "/input.smt2", data)
    print("cvc5", name, len(results), "queries agree", flush=True)
    return {"id": name, "sha256": digest(data), "granularity": granularity, "results": results}


def recheck(directory):
    evidence = (directory / "results.json").read_bytes()
    report = json.loads(evidence)
    runs = []
    path = directory / "derivations.zip"
    with zipfile.ZipFile(path, "w") as archive:
        for theory in report["theories"]:
            name = theory["id"]
            require(re.fullmatch(r"[a-z0-9-]+", name) and name not in [r["id"] for r in runs], "Invalid theory name")
            data = (directory / "smt" / (name + ".smt2")).read_bytes()
            require(digest(data) == theory["sha256"], "Altered solver input " + name)
            expected = [(g["status"], g["name"]) for g in theory["results"]]
            runs.append(check(name, data, expected, archive))
        require(len(runs) > 0, "No theories found")
        mutations = []
        for index, mutation in enumerate(report.get("mutations", []), 1):
            name = mutation["id"]
            require(name == f"mutation-{index:03d}", "Unexpected mutation ID")
            data = (directory / "smt" / (name + ".smt2")).read_bytes()
            require(digest(data) == mutation["sha256"], "Altered mutation " + name)
            expected = [("sat", "The input domain is inhabited"), ("sat", mutation["property"])]
            mutations.append(check(name, data, expected, archive))
        extra = check("literal-segment", SEGMENT, [("unsat", "Verify the literal replacement on any slash-free component")], archive)
        all_proofs = [q for r in [*runs, extra] for q in r["results"] if q["status"] == "unsat"]
        details = {
            "version": cvc5.__version__, "resultsSha256": digest(evidence), "theories": runs, "extra": extra, "mutations": mutations,
            "checked": sum(len(r["results"]) for r in runs), "derivations": len(all_proofs),
            "steps": sum(q["steps"] for q in all_proofs),
            "explicitTrustRules": sorted({rule for q in all_proofs for rule in q["explicitTrustRules"]}),
        }
        add(archive, "index.json", json.dumps(details, indent=2).encode())
    details["archiveSha256"] = digest(path.read_bytes())
    (directory / "cvc5.json").write_bytes((json.dumps(details, indent=2) + "\n").encode())
    print(f"cvc5 {cvc5.__version__} exported {len(all_proofs)} derivations including the extra string lemma.")


if __name__ == "__main__":
    require(len(sys.argv) == 2, "Pass the output directory as the sole argument")
    recheck(Path(sys.argv[1]).resolve())
