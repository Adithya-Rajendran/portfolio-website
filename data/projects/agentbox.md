---
title: "Agentbox: local agent work as a reviewable branch"
name: "Agentbox"
summary: "I give a coding agent a fresh checkout. Agentbox returns a Git branch, a diff and a report so I can review the work before it reaches my working tree."
order: 10
status: active
status_note: "The runner and automated checks are public. The isolation design still needs independent testing."
types: [software, infrastructure]
technologies: ["Python", "Docker", "MCP", "gVisor", "vLLM", "Ollama", "Git"]
role: "Runner, launcher boundaries, and result-collection workflow"
started: 2026-01-01
date_precision: year
dates_approximate: false
highlights:
  - "Each task starts with a copy of one repository."
  - "The agent has a read-only root filesystem, no network interface and a model gateway for the task."
  - "A separate Git directory holds the patch for review."
parameters:
  - label: "Result"
    value: "Reviewable Git branch"
  - label: "Agent network"
    value: "No network interface"
  - label: "Optional isolation"
    value: "gVisor"
links:
  - label: "Project repository"
    kind: repo
    url: "https://github.com/Adithya-Rajendran/agentbox"
---
## How a task comes back

The part I wanted to get right was the handoff. When the agent finishes, I want to inspect its changes with the Git tools I already use.

I built a launcher that gives the agent a scratch checkout in a container. The launcher drops capabilities and limits model access to the task. A separate Git directory collects the changes without running hooks from the agent’s checkout. I can run checks against the resulting branch.

## The trust boundary

The launcher and model gateway are trusted parts of the system. The optional gVisor runtime takes effect only when it’s installed and selected.

The public tests exercise the workflow. I still review each patch, and I haven’t established how well the container would hold up against a hostile workload.

## Evidence sources

[Launcher implementation](https://github.com/Adithya-Rajendran/agentbox/tree/951e3771780f2dbb7ccf8d56c2b16dddee257cc4/agentbox/launcher.py)
