---
title: "Rebuildable OpenStack homelab"
name: "Homelab"
summary: "I built an OpenStack cloud I can erase without losing the tools I need to reinstall it. The first three machines in the chain are Raspberry Pis."
order: 2
status: active
types: [infrastructure]
technologies: ["MAAS", "Ubuntu Core", "MicroCloud (LXD)", "Landscape", "Juju", "Canonical OpenStack", "Ceph", "VLANs", "PXE"]
role: "I designed the network, assembled the lab and run all seven machines."
started: 2022-01-01
date_precision: year
dates_approximate: false
problem: "The machines I wanted to reinstall also needed a provisioning service. Where could I run it so it would survive every rebuild?"
approach: "I run MAAS and Landscape Server on three Raspberry Pi 5s with Ubuntu Core and MicroCloud. MAAS installs Ubuntu over the network on a Dell Inspiron and three Minisforum MS-01s. The Dell hosts the Juju controller."
outcome: "I can reinstall the x86 machines over PXE while the provisioning services stay on the Pis. My NAS sits outside Ceph, so rebuilding OpenStack leaves my personal files in place."
highlights:
  - "Distributed the OpenStack control plane, compute and Ceph across three MS-01s."
  - "Separated management and storage traffic with VLANs. I configured link aggregation and jumbo frames on the paths that needed them."
  - "Kept the GPU server and NAS independent of the OpenStack deployment."
lessons:
  - "A switch port in the wrong mode can stop MAAS from commissioning a machine."
  - "When Ceph traffic took the gateway, latency went from 0.4 ms to 7 ms. Checking the route explained the jump."
next_steps:
  - "Time a complete rebuild. Record each manual step and which services stay available."
  - "Test recovery after the loss of one node. Verify a restore from the NAS separately."
links:
  - label: "A Homelab Built to Be Rebuilt"
    kind: article
    post: my-homelab
  - label: "GB10 memory-pressure notes"
    kind: article
    post: dgx-spark-unified-memory-oom-hardening
---
## What stays outside OpenStack

The NAS holds 12 TB of storage. The ASUS Ascent GX10 uses an NFS share on it for experiments. Both machines have work to do while I rebuild the cloud.

On the GX10 I use [MicroK8s to share one GPU](/blog/kubernetes-on-the-nvidia-dgx-spark/). A separate [memory guard](/portfolio/gb10-memory-guard/) can stop Docker workloads on the same host. Its scope ends at Docker.

## Related infrastructure experiments

[My Talos configuration](https://github.com/Adithya-Rajendran/homelab-talos) describes a separate three-node Kubernetes lab on Proxmox. I use OpenTofu, talhelper and Cilium. Argo CD keeps the services inside the cluster in sync with Git. An operator still runs cluster upgrades.

[The OpenStack field note](/blog/my-homelab/) follows the rebuild from the first Pi to the last mini PC. It also covers the switch configuration that cost me a DHCP lease.
