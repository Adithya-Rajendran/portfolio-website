# Ethos validation of CPC refutations against each original SMT input and claim.
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import tempfile
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

BASE = Path(__file__).resolve().parents[1]
DEFAULT_CHECKER = BASE / ".tools" / "ethos" / ("ethos.exe" if os.name == "nt" else "ethos")
DEFAULT_RULES = BASE / ".tools" / "cvc5-src" / "proofs" / "eo" / "cpc"


def require(condition, why):
    if not condition:
        raise ValueError(why)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def cases(directory):
    evidence = json.loads((directory / "cvc5.json").read_text("utf-8"))
    report = (directory / "results.json").read_bytes()
    require(digest(report) == evidence["resultsSha256"], "The solver results have changed")
    archive = directory / "derivations.zip"
    require(digest(archive.read_bytes()) == evidence["archiveSha256"], "The CPC archive has changed")
    result = []
    theories = json.loads(report)["theories"]
    require(len(theories) == len(evidence["theories"]), "Missing cvc5 cross-check")
    with zipfile.ZipFile(archive) as proofs:
        for idx, theory in enumerate([*evidence["theories"], evidence["extra"]]):
            name = theory["id"]
            require(re.fullmatch(r"[a-z0-9-]+", name), "Unexpected identifier")
            raw = proofs.read(name + "/input.smt2")
            require(digest(raw) == theory["sha256"], "Changed proof input")
            goals = theory["results"]
            if idx < len(theories):
                original = theories[idx]
                require(original["id"] == name and original["sha256"] == digest(raw), "Mismatched input for " + name)
                require(raw == (directory / "smt" / (name + ".smt2")).read_bytes(), "Altered formula for " + name)
                for key in ("name", "status"):
                    require([g[key] for g in original["results"]] == [g[key] for g in goals], "Changed claim or status")
            parts = raw.decode("utf-8").split("\n; ")
            prelude = parts[0] + "\n"
            require(len(parts) == len(goals) + 1, "Wrong number of assertions")
            for i, (goal, block) in enumerate(zip(goals, parts[1:])):
                lines = block.splitlines()
                require(lines[0] == goal["status"] + "  " + goal["name"], "Claim does not match its source label")
                require(lines[1] == "(push 1)" and lines[2].startswith("(assert ") and lines[3:5] == ["(check-sat)", "(pop 1)"],
                        "A check must have exactly one assertion")
                require(lines[5:] == (["(exit)"] if i == len(goals)-1 else []), "Unexpected extra commands")
                if goal["status"] != "unsat":
                    require(goal["status"] == "sat", "Unexpected result")
                    continue
                data = proofs.read(goal["file"])
                require(digest(data) == goal["sha256"], "Changed derivation")
                text = data.decode("utf-8").strip()
                require(text.startswith("(\n") and text.endswith("\n)"), "Invalid CPC wrapper")
                rules = re.findall(r":rule\s+([^\s()]+)", text)
                require(rules and len(rules) == goal["steps"], "Missing or mismatched rule applications")
                require(not any(re.search(r"trust|hole", rule, re.I) for rule in rules), "Incomplete derivation")
                terms = []
                for line in text[1:-1].splitlines():
                    if line.startswith("(declare-"):
                        require(line in prelude.splitlines(), "An unknown declaration appeared in the proof")
                        continue
                    terms.append(line)
                reference = prelude + lines[2] + "\n(check-sat)\n"
                result.append((goal["file"], reference, "\n".join(terms) + "\n"))
    require(len(result) == evidence["derivations"] and len(result) > 0, "Missing proof")
    return result, evidence["archiveSha256"]


def validate(directory, checker, rules, record_results=False):
    jobs, archive = cases(directory)
    version = subprocess.check_output([checker, "--show-config"], text=True, timeout=10).splitlines()[0]
    signatures = [rules / "Cpc.eo", rules / "expert" / "CpcExpert.eo"]
    rule_ids = {file.relative_to(rules).as_posix(): digest(file.read_bytes().replace(b"\r\n", b"\n"))
                for file in sorted(rules.rglob("*.eo"))}
    require(all(file.is_file() for file in signatures), "CPC signatures missing")
    args = [checker, "--require-proof-of-false", "--reference-define-fun=macro",
            *["--include=" + str(file) for file in signatures]]

    def execute(job):
        name, ref, proof = job
        with tempfile.TemporaryDirectory(prefix="cpc-") as workspace:
            reference = Path(workspace) / "goal.smt2"
            body = Path(workspace) / "derivation.cpc"
            reference.write_bytes(ref.encode())
            body.write_bytes(proof.encode())
            command = [*args, "--reference=" + str(reference), body]
            result = subprocess.run(command, capture_output=True, timeout=60)
            require(result.returncode == 0 and result.stdout.strip() == b"correct" and not result.stderr.strip(),
                    f"{name} rejected by Ethos. {result.stdout[-120:]!r} {result.stderr[:640]!r}")
        return {"file": name, "referenceSha256": digest(ref.encode()), "verdict": "correct"}

    with ThreadPoolExecutor(max_workers=3) as pool:
        verified = list(pool.map(execute, jobs))
    record = {
        "checker": version, "checkerSha256": digest(checker.read_bytes()), "signatures": rule_ids,
        "archiveSha256": archive, "refutations": len(verified), "results": verified,
    }
    if record_results:
        (directory / "ethos.json").write_bytes((json.dumps(record, indent=2) + "\n").encode())
    elif (directory / "ethos.json").is_file():
        previous = json.loads((directory / "ethos.json").read_bytes())
        for key in ("archiveSha256", "refutations", "results"):
            require(previous[key] == record[key], "Replay diverged from recorded " + key)
    print(version, len(verified), "refutations checked against the original assertions.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--checker", type=Path, default=DEFAULT_CHECKER)
    parser.add_argument("--rules", type=Path, default=DEFAULT_RULES)
    parser.add_argument("--record", action="store_true", help="Write verdicts during a fresh audit")
    options = parser.parse_args()
    validate(options.directory.resolve(), options.checker.resolve(), options.rules.resolve(), options.record)
