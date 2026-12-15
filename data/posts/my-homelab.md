---
title: "A Homelab Built to Be Rebuilt"
description: "If I erase all three OpenStack machines tonight, what still works in the morning? That question put three Raspberry Pis and an old Dell at the center of my lab."
published: 2026-03-30
revised: 2026-12-14
tags: [homelab, infrastructure]
image: d65e1fb3cb04d6c50f7e8a5ef364e1fda2f91e77-1200x630.jpg
image_alt: "A Homelab Built to Be Rebuilt. An engineering note by Adithya Rajendran."
takeaways:
  - "Three Raspberry Pis run MAAS and Landscape Server. An old Dell hosts the tools that deploy OpenStack."
  - "Each mini PC has separate links for management and Ceph replication. A switch port once kept a whole machine from booting over the network."
  - "My files and GPU experiments live outside the cloud I rebuild. I still need to time a full recovery."
changelog:
  - date: 2026-12-14
    kind: correction
    note: "Clarified that Landscape Server runs on the Raspberry Pi cluster alongside MAAS."
  - date: 2026-10-25
    kind: correction
    note: "Corrected the ASUS GX10 hardware name, dated the older Jetson snapshot, scoped the 195.1 W reading, and separated rebuildability from backup and availability claims."
next: kubernetes-on-the-nvidia-dgx-spark
next_reason: "The GX10 stays up when I rebuild OpenStack. Here’s how I share its GPU between experiments."
projects: [homelab]
---
The most useful machine in my OpenStack lab might be the old Dell Inspiron I had gathering dust. It doesn’t run any of my OpenStack workloads. That’s exactly why I can wipe all three of my mini PCs and still have a machine to put the cloud back together.

I bought the Minisforum MS-01s to try different cluster designs. After a few rounds of installing Ubuntu on three machines, I was spending too much time at the rack. I wanted to start the next experiment from my desk.

## The bootstrap problem

MAAS (Metal as a Service) can install an operating system over the network. Where do you put MAAS if you plan to erase every machine it manages?

I already had two Raspberry Pi 5s from some automation and AI HAT+ experiments. I added a third and made those the only machines in the chain that I install by hand.

![Server rack with three Minisforum MS-01 systems and an ASUS Ascent GX10.](../assets/images/05754647a9226f0938def18645edaef5169c8aec-3000x4000.jpg "The three MS-01s and the GX10. I’m leaving the cables at the bottom of the photo as evidence that I rarely have to touch the rack.")

## Tier 0 · The Raspberry Pis

The Pis run Ubuntu Core and MicroCloud. MicroCloud gives me a three-node LXD cluster where I run MAAS, Landscape Server and a few other services. One system container even runs Docker.

MAAS spends most of its time waiting for me to ask for another machine. A few watts per Pi is a good trade for keeping it available through a rebuild. Landscape can still manage the machines as they come back.

The cluster can lose one Pi and keep its quorum. I still have to plan for the loss of each service on that Pi.

## Tier 1 · The Dell Inspiron

I start with the Dell. It boots over the network with PXE. MAAS checks the hardware and installs Ubuntu. The Dell hosts my Juju controller and a small governor VM.

That puts the tools I need for a deployment one step outside the cloud. Once they’re running, I can move on to the three MS-01s.

## Tier 2 · The MS-01s

Each MS-01 has 14 cores, 20 threads, 64 GB of RAM and two 1 TB NVMe drives. I run the OpenStack control plane, compute services and Ceph storage across all three. With Intel AMT, I can get to the console remotely, even during a reinstall.

The network ports sold me on these machines. Each one has two 10 GbE SFP+ ports and two 2.5 GbE ports. I use a 10 GbE link for Ceph replication and the 2.5 GbE links for management traffic, including PXE. Household traffic stays on a separate network. I’d like everyone else in the house to keep their internet connection while I’m experimenting.

If one of the three Ceph monitors fails, the other two still have a majority. Whether my data survives a disk or node failure also depends on the number of replicas and where Ceph puts them.

## When a machine sees DHCP but gets no address

One machine could see DHCP traffic during commissioning, yet it never got a lease. An old switch setting had left the port in access mode. The switch was dropping the tagged frames.

Another time, Ceph traffic took a detour through the gateway. Latency went from 0.4 ms to 7 ms. Both problems looked more complicated from inside the cluster than they did from the switch.

Here’s the order I use now.

1. If a machine fails to boot over the network, check the VLAN on its switch port.
2. Compare the port’s tagging mode with the frames the machine sends.
3. Check that the machine gets a lease on the management network.
4. If replication is slow, check the route to the other Ceph node. In my lab, that traffic stays on the replication VLAN.

## What stays up during a rebuild

![Self-built NAS in a Jonsbo case.](../assets/images/a5a321dbfca127ff884382a400c39cd812aa6f0d-2992x2992.jpg "My self-built NAS, inspired by an LTT video about the case.")

My 12 TB NAS holds personal files, media and backups. I can erase Ceph without erasing the copies on the NAS. To find out how useful those copies are, I need to restore from them and measure how long it takes.

My ASUS Ascent GX10 also sits outside OpenStack. It runs [MicroK8s and the NVIDIA GPU Operator](/blog/kubernetes-on-the-nvidia-dgx-spark/). I mount a share from the NAS over NFS so my experiments have somewhere to keep their data.

![NVIDIA Jetson Nano on a shelf.](../assets/images/b70060c0abca9a0239f186395795e2e8fb2538cb-3000x4000.jpg "The older Jetson Nano in the March 2026 lab snapshot.")

That’s the original Jetson Nano from my March 2026 notes. I’d tried using it for a smart home project, and by March it was idle. I used a different board, a Jetson Orin Nano, for the [driving detection study](/portfolio/driving-detection-evaluation/). My [scene memory pilot](/portfolio/robot-scene-memory/) started with a much smaller question about what a camera can reliably tell me about a shelf.

## What I still need to measure

The cloud runs my experiments, COS dashboards and test instances of PostgreSQL and MySQL. I call this my “production” lab, which is a generous name for a collection of machines in a closet. I haven’t set an availability target.

For the next rebuild, I want to start a timer when I erase the x86 machines. I’ll record each manual step and which services stay up. The time I care about is when I can start a new VM and use it again.

## Two hundred watts

![Power meter reading 195.1 W.](../assets/images/adc6edf20d6de769336598518359c1a1fb9719bd-2388x2984.jpg "The rack drew 195.1 W when I took this photo.")

That reading includes the switches, the Pis, the OpenStack machines and the GPU tier. The CPUs weren’t under a full benchmark load. To work out what the rack costs me to run, I’d need a longer trace that includes both the quiet hours and the experiments.
