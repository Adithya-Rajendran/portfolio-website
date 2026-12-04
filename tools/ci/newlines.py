# The newline check: each tracked text file ends with exactly one newline, and a file with a NUL byte or no bytes is not text.
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def git_files(root):
    try:
        top = subprocess.run(["git", "-C", root, "rev-parse", "--show-toplevel"], capture_output=True, check=True, text=True).stdout.strip()
        if os.path.realpath(top) != os.path.realpath(root):
            return None
        out = subprocess.run(["git", "-C", root, "ls-files", "-z"], capture_output=True, check=True).stdout
    except (OSError, subprocess.CalledProcessError):
        return None
    return [os.fsdecode(p) for p in out.split(b"\0") if p]


def job_files(home, job):
    sha = os.path.basename(job.rstrip("/")).split("-")[2]
    out = subprocess.run(["git", "--git-dir", os.path.join(home, "repo.git"), "ls-tree", "-r", "-z", "--name-only", sha],
                         capture_output=True, check=True).stdout
    return [os.fsdecode(p) for p in out.split(b"\0") if p]


def tracked(root):
    names = git_files(root)
    if names is None and os.environ.get("CI_HOME") and os.environ.get("CI_JOB"):
        names = job_files(os.environ["CI_HOME"], os.environ["CI_JOB"])
    if names is None:
        raise SystemExit("newlines: no list of tracked files: run the check in a git checkout or in a job of the CI host")
    return sorted(names)


def problem(data):
    if not data or b"\0" in data:
        return None
    if not data.endswith(b"\n"):
        return "no newline at the end"
    rest = data[:-1]
    if rest.endswith(b"\r"):
        rest = rest[:-1]
    if rest.endswith(b"\n"):
        return "more than one newline at the end"
    return None


def check(root, names):
    found = []
    for name in names:
        path = os.path.join(root, name)
        if os.path.islink(path) or not os.path.isfile(path):
            continue
        with open(path, "rb") as f:
            p = problem(f.read())
        if p:
            found.append("%s: %s" % (name, p))
    return found


def main(argv=None):
    root = os.path.abspath((argv or sys.argv[1:] or [ROOT])[0])
    names = tracked(root)
    found = check(root, names)
    for line in found:
        print(line)
    print("newlines: %d files, %d problems" % (len(names), len(found)))
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
