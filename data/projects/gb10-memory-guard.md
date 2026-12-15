---
title: "A memory-pressure guard for GB10 Docker workloads"
name: "GB10 memory guard"
summary: "Three model loads left my ASUS GX10 unreachable over SSH. I built a guard that estimates how much memory the host has left and how fast a Docker workload is using it."
order: 8
status: active
status_note: "The host recovered in two tests with the earlier settings. I still need to repeat them with the current settings."
types: [infrastructure, software]
technologies: ["Python", "Linux", "systemd", "cgroup v2", "Docker", "NVIDIA GB10"]
role: "Failure analysis, guard implementation, and documentation"
started: 2026-01-01
date_precision: year
dates_approximate: false
highlights:
  - "I set a target of ten samples per second for the Linux memory counters."
  - "The guard uses the rate of change to estimate how much memory will remain in half a second."
  - "The log records the Docker scope, the intervention and the readings around it."
parameters:
  - label: "Current soft threshold"
    value: "8 GiB"
  - label: "Current hard threshold"
    value: "3 GiB"
  - label: "Covered runtime"
    value: "Docker scopes"
links:
  - label: "Guard implementation"
    kind: repo
    url: "https://github.com/Adithya-Rajendran/gb10-hardening"
  - label: "Memory-pressure investigation"
    kind: article
    post: dgx-spark-unified-memory-oom-hardening
---
## The intervention

I measured memory use rising by 17 to 41 GiB per second as vLLM allocated its cache. The host can keep losing memory for seconds after I stop a process. Waiting until the last few gigabytes are gone can be too late.

My guard checks the rate of change as well as the amount left. If it projects a drop below the hard limit within half a second, it can stop the workload early. That buys time for the host at the cost of sometimes stopping a load that would have fit.

## What remains untested

In the 95 GB stress test, the host recovered after the estimate fell to 3.6 GiB. I used a 4 GiB hard limit and a 1 GiB setting for `min_free_kbytes`. The current defaults are 3 GiB and 256 MiB. The full traces are still private.

The guard looks for Docker scopes. It cannot stop native processes, rootless Docker workloads or MicroK8s pods. Its fallback can select an unrelated container. Even in dry-run mode, startup cleanup can drop host caches.
