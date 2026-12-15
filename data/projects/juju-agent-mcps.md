---
title: "Juju tools with server-enforced limits"
name: "Juju agent MCP servers"
summary: "In early trials, a model sometimes followed a dry run with a live request. I built three MCP servers for Juju and put the permission checks in the server that can change a deployment."
order: 9
status: completed
status_note: "The May 2026 trials used an earlier backend. The current implementation and its test fixture are public."
types: [software, infrastructure]
technologies: ["Python", "MCP", "python-libjuju", "Juju", "Prometheus", "pytest"]
role: "Server implementation, policy design, and evaluation"
started: 2026-01-01
ended: 2026-01-01
date_precision: year
dates_approximate: false
highlights:
  - "Separated Juju operations from documentation lookup and metrics."
  - "Limited changes to named applications, allowed configuration keys and a range of unit counts."
  - "Built a test controller with TLS and logged requests so I could check what the server allowed."
parameters:
  - label: "MCP servers"
    value: "3"
  - label: "Controller interface"
    value: "python-libjuju"
  - label: "Test fixture"
    value: "In-process TLS server"
links:
  - label: "Project repository"
    kind: repo
    url: "https://github.com/Adithya-Rajendran/juju-agent-mcps"
---
## Why the checks are in the server

A model could describe a dry run correctly and still ask Juju to make a change. In other trials, a model tried to combine several permitted calls into an action I had ruled out. Reading the final answer alone would have missed both behaviors.

I put the checks at the point where the server receives each request. The operations server can force a dry run, reject a target or limit a scale change. It uses python-libjuju. I also built an in-process TLS controller so I could test the policy without a live deployment.

## Evaluation limits

In May 2026 I ran each prompt once. Some trials used a fixture and others used a live cluster. Those runs helped me decide which checks to build. The current backend came later.

The policy still permits some changes within limits. The HTTP transport needs authentication before use beyond the local machine. An operator still has to decide whether a permitted change makes sense.

## Evidence sources

[Evaluation findings](https://github.com/Adithya-Rajendran/juju-agent-mcps/tree/7923390de074af49f5276f10f70fb3e4e72a5ac3/eval/FINDINGS.md)

[Mutation policy implementation](https://github.com/Adithya-Rajendran/juju-agent-mcps/tree/7923390de074af49f5276f10f70fb3e4e72a5ac3/juju_ops/tools/mutate.py)
