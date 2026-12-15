---
title: "Local coding agents: task success and resource use"
name: "Local coding-agent benchmarks"
summary: "I gave seven local coding setups the same 18 tasks on one GX10. The fastest solved 8. Flash-Next 4-bit solved 13. Median time per task rose from 4.3 to 8.7 minutes."
order: 7
status: active
status_note: "I published the data on October 25, 2026. Some code needed to rerun the tests is still missing."
types: [research, software]
technologies: ["Python", "Docker Sandboxes", "vLLM", "llama.cpp", "Ollama", "NVIDIA GB10"]
role: "I designed the benchmark, ran all seven setups and checked each patch against the tests."
started: 2026-01-01
date_precision: year
dates_approximate: false
featured: 3
cover: 098eccdc6efeb653e079afec9c050554ce6eb959-1036x650.png
cover_alt: "Scatter plot of resolved coding tasks out of eighteen against median task time."
cover_caption: "Each dot represents one setup. Most tasks had one attempt per setup."
problem: "If I have one machine and a queue of bugs, which setup gives me the most useful work for the time it takes?"
approach: "I graded each patch with tests and kept the failed attempts in the results. I recorded elapsed time, GPU energy and memory use for each setup, including runs with agents working in parallel."
highlights:
  - "Published the task definitions, individual attempts, server configurations and measurements."
  - "Compared seven setups on 18 tasks from recent pull requests and 11 tasks from SWE-bench Pro."
  - "Recorded how little free memory remained during each run so I could compare setups on the same 128 GB machine."
parameters:
  - label: "Hardware"
    value: "ASUS GX10 · GB10"
  - label: "Unified memory"
    value: "128 GB"
  - label: "Task sets"
    value: "18 fresh PR / 11 Pro"
results:
  - metric: "Fresh-PR tasks resolved"
    value: "8–13 / 18"
    note: "Range across seven configurations in the Oct 25 snapshot. Small, mostly single-attempt samples; not a general leaderboard."
  - metric: "SWE-bench Pro subset"
    value: "2–7 / 11"
    note: "Same snapshot; errors count as unresolved. This is an 11-task subset, not the full benchmark."
links:
  - label: "Benchmark repository"
    kind: repo
    url: "https://github.com/Adithya-Rajendran/dgx-spark-benchmarks"
  - label: "Released dataset v0.3.0"
    kind: dataset
    url: "https://doi.org/10.5281/zenodo.23539595"
---
## What the record supports

The quickest setup left ten tasks unresolved. Two slower setups left five. The table lets me compare the tradeoff I actually face when I start a job on the GX10.

I count an error as an unresolved task. The energy figures come from the GPU sensor. They leave out the rest of the machine. When attempts overlap, I use the whole run to avoid counting the same energy twice.

The serving engine, model settings and quantization change between setups. These results compare the combinations. They can’t tell me how much of the difference comes from a model’s weights alone.

## Limits and next run

Most tasks had one attempt per setup. A couple of different outcomes could change the order. I used recently merged pull requests, but I can’t rule out overlap with training data.

The report and data are public. To make a full rerun possible, I still need to release parts of the code that ran the tasks. Then I want to repeat the close comparisons.

## Evidence sources

[Study report](https://github.com/Adithya-Rajendran/dgx-spark-benchmarks/tree/f69a046e4b43c5f477f42e59debdbe3aca20edd7/report/REPORT.md)

[Versioned data snapshot](https://github.com/Adithya-Rajendran/dgx-spark-benchmarks/tree/f69a046e4b43c5f477f42e59debdbe3aca20edd7/data)
