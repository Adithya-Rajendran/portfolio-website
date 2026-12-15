---
title: "Keeping my ASUS GX10 reachable under memory pressure"
description: "Three model loads cost me three power cycles. I traced what Linux could see, why SSH stopped responding and when my guard should stop a Docker workload."
published: 2026-10-21
revised: 2026-12-14
tags: [homelab, infrastructure, gpu, linux, memory, gb10]
image: 76bc367d04d33ffd82584e49dca6f21ab644c53e-1200x630.jpg
image_alt: "Keeping my ASUS GX10 reachable under memory pressure. An engineering note by Adithya Rajendran."
takeaways:
  - "In one incident, available memory reached zero while swap was still 81% free. My earlyoom settings required both to run low."
  - "I now check how fast memory falls as well as how much is left. That gives the host time to recover, but it can also stop a load too early."
  - "The stress tests used an older 4 GiB threshold. The current 3 GiB setting still needs the same test."
changelog:
  - date: 2026-12-14
    kind: update
    note: "Added a sequence for comparing memory readings. Separated the earlier stress tests from the current settings and moved the recovery risks ahead of the examples."
  - date: 2026-10-25
    kind: correction
    note: "Corrected memory-estimate and Linux-setting explanations, Docker and dry-run behavior, and an inconsistent numerical example; distinguished current defaults from earlier stress tests."
next: kubernetes-on-the-nvidia-dgx-spark
next_reason: "I also use the GX10 for Kubernetes experiments. Here’s what GPU time-slicing changes and why the Docker guard can’t help those pods."
projects: [homelab, gb10-memory-guard]
---
One line in my July logs still looks strange to me. Available memory had hit zero. I still had almost 13 GiB of free swap. I couldn’t get in over SSH to stop the model I’d started loading.

I lost access to my ASUS Ascent GX10 three times in July 2026. Each outage lasted 35 to 65 minutes and ended with a power cycle. After the third one, I wanted a way to stop a model load while the machine could still do something about it.

The GX10 uses NVIDIA’s GB10, the same chip as the DGX Spark. The CPU and GPU share a pool of physical memory. When I budget for a model, I also have to leave room for the operating system, including the SSH session I’ll need if I get the estimate wrong.

## What happened in July

On July 1, I started Qwen3.5-122B-A10B (NVFP4) in vLLM with `--gpu-memory-utilization 0.85`. About ten minutes into the load, the kernel logged roughly 920 copies of this message in a minute.

```text
NVRM: GPU0 nvCheckOkFailedNoLog: Check failed: Out of memory [NV_ERR_NO_MEMORY] ... _memdescAllocInternal(pMemDesc) @ mem_desc.c:1336
```

The journal went quiet for 39 minutes. I tried the same model again that afternoon and lost the machine again. On July 7, Nemotron-3-Super-120B did the same thing with `--gpu-memory-utilization 0.70`.

One detail helped me piece the timeline together. While the journal was silent, rsyslog had kept some of the kernel’s hung-task reports in `/var/log/kern.log`. If your system keeps both logs, compare their timestamps before you assume the kernel stopped.

The reports fit a possible reclaim livelock. The kernel kept trying to free memory while ordinary services made no progress. I can’t prove the full sequence from the surviving logs. I had `panic=0`, `hung_task_panic=0` and no watchdog to restart the machine.

## Why nothing stepped in

The kernel’s out-of-memory killer did run. It picked processes including `wireplumber`, `pipewire` and `dbus-daemon`. The model server survived. In the task dump, `VLLM::EngineCor` showed about 32 MB of resident memory. That number told me very little about the effect of loading a 122-billion-parameter model on this machine.

By July 7, I had installed earlyoom. Here are two of its readings, one minute apart.

```text
17:20:21 earlyoom: mem avail: 11054 of 124546 MiB ( 8.88%), swap free: 13294 of 16383 MiB (81.14%)
17:21:21 earlyoom: mem avail:     0 of 124546 MiB ( 0.00%), swap free: 13233 of 16383 MiB (80.77%)
```

In 60 seconds, available memory fell from 11,054 MiB to zero. My settings, `-m 15 -s 5`, required available memory to fall below 15% **and** free swap to fall below 5%. With 80.77% of swap still free, earlyoom had no reason to intervene.

The SSH daemon was alive, too. Its `oom_score_adj` was already −1000. New logins spent more than two minutes waiting for memory in uninterruptible sleep. Protecting the daemon from the OOM killer solved only part of the problem.

## Where the memory went

This is part of the July 1 out-of-memory (OOM) report.

```text
active_anon:28827 inactive_anon:1132 active_file:803 inactive_file:909 shmem:30076
slab_unreclaimable:402640 free:149983      Free swap = 11559468kB / 16777212kB
Node 0 Normal free:41640kB min:44924kB ... all_unreclaimable
```

The units matter. The first line counts pages. Fields marked `kB` use a different unit. At 4 KiB per page, the anonymous, file, shared-memory and unreclaimable slab counts shown here add up to about 1.8 GiB.

The Normal zone was below its minimum, and the kernel reported `all_unreclaimable`. The excerpt doesn’t account for all of RAM. Subtracting those few fields from the total would give me no reliable estimate of what the NVIDIA driver held.

### How much memory a model actually gets

I start with the number Linux reports as `MemTotal`, about 121.6 GiB on this GX10. I used the boot log and `/proc/iomem` to account for roughly 6.5 GiB outside that total.

- The firmware never hands about 0.37 GiB to Linux.
- The firmware reserves another 3.55 GiB. The largest block is 2.56 GiB. Its only label is `reserved`.
- The `struct page` array takes 2.10 GiB, at 64 bytes for each 4 KiB page.
- The kernel image and other early allocations take about 0.45 GiB.

Those numbers vary by installation. Even on this one, the size of the model file tells me very little about the peak. Loading weights, profiling, repacking them and allocating the key-value (KV) cache all take memory. The vLLM budget uses GPU-visible memory. The host has to live in that same space.

## When MemAvailable overstates usable headroom

An October vLLM run gave me a stranger pair of readings. The machine was struggling to respond, yet Linux estimated that more than 100 GiB was available.

```text
MemAvailable: 111.5 GiB
MemFree:        7.0 GiB
```

Low `MemFree` is common on a machine with a busy cache. What caught my eye was `KReclaimable`. It had grown to around 100 GB as the workload grew. Linux counts some reclaimable memory toward `MemAvailable`. I couldn’t count on getting those pages back quickly enough to keep SSH responsive.

### Check the counters together

1. With the machine idle, save the output of the command below.
2. Repeat the check while the model loads.
3. Take another reading when the model serves requests.
4. After the process exits, take a final reading.

```bash
grep -E 'MemFree|MemAvailable|KReclaimable|SReclaimable' /proc/meminfo
```

For each reading, compare the counters with memory pressure and SSH response time. Use values from the same snapshot for each calculation. Convert the values to the same unit before you subtract them.

Here’s the estimate I used in [gb10-memguard](https://github.com/Adithya-Rajendran/gb10-hardening). The guard works in bytes.

```text
TrueAvailable = MemAvailable - KReclaimable + SReclaimable
```

`KReclaimable` includes `SReclaimable`. Adding the latter back removes only the non-slab portion from my estimate. I called the result `TrueAvailable` in the code. In hindsight, the name gives it more certainty than it deserves.

The [kernel’s estimate](https://github.com/torvalds/linux/blob/master/mm/show_mem.c) already discounts some reclaimable memory. My shortcut can subtract memory the kernel could recover. The result can even go negative. I use it to decide when to intervene on this machine.

### What changed with the inference engine

After some vLLM runs, `KReclaimable` stayed high until I wrote to `/proc/sys/vm/drop_caches`. I saw a sharp drop after that write. I don’t know how much the kernel would have recovered on its own.

With llama.cpp on October 19, `KReclaimable` stayed near 0.3 GiB while the server ran. Memory use showed up in the ordinary used count. The big increase came **after** exit. I still don’t know why the two engines behaved differently.

## The guard

I wrote a small Python daemon with the standard library. It aims to read `/proc/meminfo` every 100 ms. Each sample gives it an estimate of the memory left and the rate at which that estimate is falling.

The guard can stop a Docker workload and discard its unsaved work. Its fallback can select an unrelated container. Even with `MEMGUARD_DRY_RUN=1`, startup cleanup can still drop system caches. If you only need to observe the host, use the read-only counter check above.

These are the defaults in [commit af4cd3c](https://github.com/Adithya-Rajendran/gb10-hardening/tree/af4cd3caf53e48e32f82af1ef0d43d0e61b563ef).

- **Fast drop.** If headroom falls faster than 2 GiB/s, the guard projects it 0.5 seconds ahead. If the estimate falls below 3 GiB in that interval, it sends SIGKILL.
- **Hard limit.** Below 3 GiB, the guard sends SIGKILL immediately.
- **Sustained pressure.** After a total of 2 seconds below 8 GiB in one episode, the guard sends SIGTERM. If the process remains and the episode continues for another 10 seconds, it sends SIGKILL.

### Why a rate rule

During KV cache allocation, I measured drops of 17 to 41 GiB/s. My early guard kept about 20 GiB in reserve just to survive that burst. That cost me roughly a sixth of the machine even when the workload had settled.

I switched to looking half a second ahead. At 17 GiB/s, that gives a trigger point of about 11.5 GiB. At 41 GiB/s, it moves to about 23.5 GiB. A steady workload can use more of the machine. A fast load that would have finished with 6 GiB left can still get cut off early.

I saw headroom fall another 0.6 GiB after one stop and 14.6 GiB after another. It can take seconds for the kernel or driver to release allocations. Half a second is my compromise, and either of those numbers could change with a different workload.

### Why the slow rule has hysteresis

I replayed two and a half days of readings. The estimate crossed the 8 GiB threshold 116 times. Each trip back across the line used to reset the timers.

Now the guard counts time below 8 GiB until headroom reaches at least 9 GiB and the fast-drop rule clears. That gap between the thresholds is the hysteresis. Those 116 crossings became nine episodes.

Clean exits after SIGTERM took 0.5 to 7.6 seconds in my logs. That’s where the 10-second wait came from.

### How the guard chooses a container

An early version asked Docker to stop the workload. During one test, the API call timed out after three seconds. The exception took down the guard. By the time systemd had restarted it twice, my headroom estimate was negative.

The guard now reads `/proc` and looks under `/sys/fs/cgroup/system.slice/docker-*.scope`. It looks for `vllm`, `llama-server` or `ollama` in a command line. I added the last two after the first matcher missed a llama.cpp server on October 19.

If several containers match, the guard uses the most recent scope modification time. It can’t tell which container used the most GPU memory. For a hard limit or fast drop with no match, it looks for the largest sum of resident memory in a Docker scope. That sum must reach 8 GiB. Shared pages can count more than once.

The guard sends SIGTERM to processes in the scope. For SIGKILL, it writes to `cgroup.kill`.

```python
def kill_scope(scope, sig):
    if sig == "KILL":
        with open(os.path.join(scope, "cgroup.kill"), "w") as f:
            f.write("1")  # request SIGKILL for the cgroup and descendants
```

Only then does it ask Docker for a readable name. That lookup can still delay the next check by three seconds. If a target remains after 20 seconds and headroom is still below 3 GiB, the guard tries the next one.

### Cleaning up after a kill

I once dropped caches three seconds after a stop. The vLLM process took about ten seconds to exit. I’d cleaned up before it was done.

The guard now waits for the scope’s process list to empty, up to 60 seconds. A separate check runs every five seconds. It can also drop caches when non-slab `KReclaimable` exceeds 8 GiB and the matcher finds no inference container.

The matcher can miss work outside Docker. Dropping caches affects the whole host and can increase I/O. The [kernel documentation](https://docs.kernel.org/admin-guide/sysctl/vm.html#drop-caches) explains that cost.

### Keeping the guard itself alive

At startup, the guard tries `mlockall()` and records the result. The service uses `OOMScoreAdjust=-1000`, `Nice=-10` and automatic restarts.

The guard writes its decisions to a file with `fsync`, to the journal and, when available, to `/dev/kmsg`. It logs one CSV sample per second in normal use and about five per second during a drop, a stall or a low-memory episode. A slow disk can still delay the loop.

## What the tests established

The first thing I wanted to know was whether I could log back in. In an early comparison, a new SSH session opened almost immediately with the guard. Without it, the same check took about 50 seconds. I didn’t record a precise time for the faster login.

The [test summaries](https://github.com/Adithya-Rajendran/gb10-hardening) describe three runs.

- **82 GB overcommit test.** The guard intervened at 19.4 GiB. Headroom fell to 18.8 GiB and recovered in four seconds.
- **95 GB overcommit test.** Headroom reached 3.6 GiB. The machine recovered without a power cycle.
- **75 GB model.** The model served requests for 4.1 hours. Headroom stayed between 12 and 21 GiB. The guard never intervened.

### Scope and tested versions

The repository records Ubuntu with kernel `7.0.0-1019-nvidia`, driver `595.99.02`, systemd, cgroup v2 and Docker. The July machine used driver `595.71.05`. By October, both the driver and vLLM had changed, and earlyoom saw a much larger process footprint. I can’t attribute that change to either one alone.

The successful stress tests used a **4 GiB hard limit** and **1 GiB for `min_free_kbytes`**. The current values are **3 GiB** and **256 MiB**. I haven’t run the same sequence with those settings. The repository contains summaries, but the full traces aren’t public.

## The other layers

I also wanted SSH to start quickly and logs to survive a reboot. These are excerpts from the numbered sections of `apply.sh` for my host. They change system behavior, and the optional recovery settings can interrupt all workloads.

### sshd

Ubuntu used socket activation on this machine. I kept `ssh.service` running so a new connection wouldn’t also have to start the daemon. I used this systemd configuration for SSH and journald.

```text
[Service]
OOMScoreAdjust=-1000
MemoryMin=256M
CPUWeight=1000
IOWeight=1000
```

`MemoryMin` protects memory that a service uses, up to its effective limit. It sets aside no extra memory for the next login. Parent limits and other protected services affect the result.

`CPUWeight` and `IOWeight` change how the controllers divide resources under load. Neither can release a blocked allocation. I also gave `user.slice` best-effort protection with `MemoryLow=1G`. The [systemd reference](https://www.freedesktop.org/software/systemd/man/latest/systemd.resource-control.html) describes those controls.

### Kernel settings

```text
vm.min_free_kbytes = 262144
vm.watermark_boost_factor = 0
kernel.sysrq = 1
kernel.hung_task_timeout_secs = 120
kernel.hung_task_warnings = -1
```

`min_free_kbytes` affects the free-memory thresholds in each zone. I raised it from about 45 MB to 1 GiB, then lowered it to 256 MiB to recover some capacity. It doesn’t create a separate pool of emergency RAM.

I disabled the extra reclaim boost for fragmentation. Normal reclaim still runs. The SysRq setting controls keyboard functions. Administrative writes to `/proc/sysrq-trigger` have separate rules. I used the kernel references for [VM controls](https://docs.kernel.org/admin-guide/sysctl/vm.html) and [SysRq](https://docs.kernel.org/admin-guide/sysrq.html).

### earlyoom as a backstop

```text
-r 60 -m 5,3 -s 100,100 -g --prefer '^(vllm|VLLM::.*|llama-server|ollama)$'
```

The swap settings remove the low-swap requirement that kept earlyoom waiting in July. The memory thresholds request SIGTERM below 5% and SIGKILL below 3%. The installer also has an avoid list.

earlyoom uses `MemAvailable`. My guard uses the estimate above. You can’t tell which one will act first just by comparing the thresholds.

### Automatic recovery

**This option can reboot the host and lose the current run.** I accept that risk for unattended benchmarks. With `--auto-recover`, the installer sets these kernel options.

```text
kernel.hung_task_panic = 1
kernel.softlockup_panic = 1
kernel.panic_on_oops = 1
kernel.panic = 20
```

The installer also sets `RuntimeWatchdogSec=60s`. The [systemd watchdog](https://www.freedesktop.org/software/systemd/man/latest/systemd-system.conf.html#RuntimeWatchdogSec=) needs a working watchdog device. It can reset the machine if systemd stops servicing it. A stall can still leave systemd responsive enough to service the watchdog.

### Logs and background services

I set a five-second sync interval for the persistent journal and a 2 GB limit. A stalled disk can still lose the last entries. The optional `--trim` setting disables DGX Dashboard services that took about 380 MiB on my machine. It leaves `fwupd` and `snapd` running.

## The SSH client side

My client used to give up after about 45 seconds without a reply. With multiplexing, that took every session on the shared connection down at once. I changed the client to wait for 12 missed replies at 15-second intervals.

```text
Host gx10
  ServerAliveInterval 15
  ServerAliveCountMax 12
  ControlMaster auto
  ControlPath ~/.ssh/cm-%r@%h:%p
  ControlPersist 24h
```

On this machine, interactive sessions run under `user.slice`. A benchmark started there can consume the memory I wanted for a login. To keep the benchmark outside that slice, run it as a system service. Specify the user and working directory. A user service stays in the same hierarchy.

## Caveats

The guard can act only on the Docker scopes it scans. It misses native servers, VMs, rootless Docker and MicroK8s pods. A stable workload that stays below 8 GiB can also trip the slow rule.

The optional `MEMGUARD_SOFT_NEEDS_PSI=1` setting adds a memory pressure check to the slow rule. If the guard cannot read the pressure data, it uses the plain slow rule. The hard limit and rate check stay the same. I’ve left the option off while I collect a baseline.

My next test is the 95 GB case with the current settings. I want to put the configuration, CSV trace, action log and time to a fresh SSH login side by side. That last measurement is the one I wish I’d taken properly the first time.
