---
title: "Sharing the ASUS GX10 GPU with MicroK8s"
description: "I wanted to run a notebook and an inference server on the same ASUS GX10. Here’s how I set up MicroK8s and checked what Kubernetes could actually schedule."
published: 2026-03-06
revised: 2026-12-14
tags: [homelab, infrastructure, containers, gpu, kubernetes]
image: f7262ad111d71cc3ac48d2bd2b7d837facf01770-1200x630.jpg
image_alt: "Sharing the ASUS GX10 GPU with MicroK8s. An engineering note by Adithya Rajendran."
takeaways:
  - "MicroK8s has its own image store. An image in Docker can still be missing when a pod starts."
  - "Four scheduling slots share one GPU and one memory pool. A busy pod can still affect the others."
  - "I kept the versions from my March setup. In October I checked the sample image manifest without repeating the installation."
changelog:
  - date: 2026-12-14
    kind: update
    note: "Separated the setup, verification and rollback steps. The version numbers and sample output come from the earlier notes."
  - date: 2026-10-25
    kind: correction
    note: "Corrected the hardware name to ASUS Ascent GX10, documented version limits and Arm64 image availability, and clarified time-slicing and the Docker-only scope of the separate memory guard."
next: dgx-spark-unified-memory-oom-hardening
next_reason: "What happens when the GPU takes memory that SSH needs? My investigation covers three outages on this machine and the guard I built for Docker."
projects: [homelab]
---
Here’s what I wanted from a single GPU. I could leave an inference server running and still try an idea in a notebook. My ASUS Ascent GX10 has one GPU. If the server’s pod requested that GPU, Kubernetes had nothing left to offer the notebook.

The fix was to change what Kubernetes could schedule. The catch was that I could give four pods access to the GPU long before I knew whether all four would fit in memory.

## Version and validation scope

My GX10 uses NVIDIA’s GB10 chip, the same platform as the DGX Spark. I ran Docker alongside MicroK8s on a single Arm64 machine.

These are my March 2026 notes. I used MicroK8s `1.32/stable` and NVIDIA GPU Operator `v25.10.1`. I didn’t record the host driver version or the exact test date. In October I checked the documentation and the CUDA image manifest. I haven’t repeated the full installation with those versions.

Before you use the commands, check that the host driver detects the GPU. The installation below leaves the host driver in place.

## Installing MicroK8s

Install MicroK8s on the GX10. Wait for the cluster to start.

```bash
sudo snap install microk8s --classic --channel=1.32/stable
sudo microk8s status --wait-ready
```

Add your account to the `microk8s` group. Start a shell with that group. Check the node status.

```bash
sudo usermod -aG microk8s $USER
newgrp microk8s
microk8s kubectl get nodes
```

When the node shows `Ready`, enable the three add-ons.

```bash
microk8s enable dns
microk8s enable hostpath-storage
microk8s enable helm3
```

I use two aliases in the rest of this post. Set them in the current Bash session.

```bash
alias kubectl='microk8s kubectl'
alias helm='microk8s helm3'
```

## Docker and MicroK8s use separate image stores

This is the first place I look when a pod can’t find an image that I can see in `docker images`. MicroK8s runs its own containerd. A Docker pull puts the image in Docker’s store.

If you use a registry, you can skip the import. For a local build, check that the image supports `linux/arm64`. Replace `myimage:latest` with your local tag. Import the image into MicroK8s.

```bash
docker tag myimage:latest myimage:local
docker save myimage:local | microk8s ctr images import -
```

In the pod specification, set `image` to `myimage:local`. Set `imagePullPolicy` to `Never`. On a larger cluster, repeat the import on each node that can run the pod.

## Installing the NVIDIA GPU Operator

The operator configures the container toolkit and the device plugin. On my machine the host already manages the NVIDIA driver. That’s why the command sets `driver.enabled=false`.

### Add the NVIDIA Helm repository

Add the repository. Refresh its index. Check that the list contains `nvidia`.

```bash
helm repo add nvidia https://helm.ngc.nvidia.com/nvidia
helm repo update nvidia
helm repo list | grep nvidia
```

### Install the GPU Operator

MicroK8s runs as a snap. The operator needs the configuration template, the live configuration and the socket for that instance of containerd. Before you run the command, check the three paths under `/var/snap/microk8s/`. A different Kubernetes installation can put them elsewhere.

```bash
helm install gpu-operator -n gpu-operator --create-namespace \
  nvidia/gpu-operator \
  --version=v25.10.1 \
  --set driver.enabled=false \
  --set toolkit.enabled=true \
  --set toolkit.env[0].name=CONTAINERD_CONFIG \
  --set toolkit.env[0].value=/var/snap/microk8s/current/args/containerd-template.toml \
  --set toolkit.env[1].name=CONTAINERD_SOCKET \
  --set toolkit.env[1].value=/var/snap/microk8s/common/run/containerd.sock \
  --set toolkit.env[2].name=RUNTIME_CONFIG_SOURCE \
  --set-string toolkit.env[2].value=file=/var/snap/microk8s/current/args/containerd.toml
```

Check the operator pods.

```bash
kubectl get pods -n gpu-operator
```

If a pod reports `CrashLoopBackOff` with a socket error, compare `CONTAINERD_SOCKET` with the socket on the host.

### Verify GPU access

I use the CUDA vector addition sample for a simple check. On October 25, 2026, the manifest for this tag listed both `linux/arm64` and `linux/amd64`. Running the sample tells you whether the pod can use the GPU on your machine.

Save this pod specification as `cuda-test.yaml`.

```yaml
# cuda-test.yaml
apiVersion: v1
kind: Pod
metadata:
  name: cuda-vectoradd
spec:
  restartPolicy: OnFailure
  runtimeClassName: nvidia
  containers:
  - name: cuda-vectoradd
    image: "nvcr.io/nvidia/k8s/cuda-sample:vectoradd-cuda12.5.0-ubuntu22.04"
    resources:
      limits:
        nvidia.com/gpu: 1
```

Create the pod. Check its status.

```bash
kubectl apply -f cuda-test.yaml
kubectl get pod cuda-vectoradd
```

If the pod stays in `Pending`, check the events with `kubectl describe pod cuda-vectoradd`. When the pod completes, read the log.

```bash
kubectl logs cuda-vectoradd
```

Look for `Test PASSED`. This is the [example output from NVIDIA](https://docs.nvidia.com/datacenter/cloud-native/gpu-operator/latest/getting-started.html). The [sample catalog](https://catalog.ngc.nvidia.com/orgs/nvidia/k8s/containers/cuda-sample) lists the image tags.

```text
[Vector addition of 50000 elements]
Copy input data from the host memory to the CUDA device
CUDA kernel launch with 196 blocks of 256 threads
Copy output data from the CUDA device to the host memory
Test PASSED
Done
```

Delete the test pod.

```bash
kubectl delete -f cuda-test.yaml
```

## GPU time-slicing on one GPU

With time-slicing, the NVIDIA device plugin advertises several slots for the same GPU. The workloads take turns on the hardware. They share the GX10’s 128 GB of unified memory with each other and with the host. A fault in one workload can affect the others.

I chose four slots for my lab. There’s no 32 GB partition waiting for each pod. Before you change the policy, check which workloads use the GPU. Schedule the plugin restart for a time when you can interrupt them.

### Step 1 · Create the time-slicing ConfigMap

Set `replicas` to the number of slots you want to advertise.

```bash
cat <<'EOF' | kubectl apply -n gpu-operator -f -
apiVersion: v1
kind: ConfigMap
metadata:
  name: time-slicing-config
data:
  any: |-
    version: v1
    flags:
      migStrategy: none
    sharing:
      timeSlicing:
        resources:
        - name: nvidia.com/gpu
          replicas: 4
EOF
```

### Step 2 · Patch the ClusterPolicy

Point the device plugin at the `any` entry in the ConfigMap.

```bash
kubectl patch clusterpolicy/cluster-policy -n gpu-operator --type merge -p \
  '{"spec":{"devicePlugin":{"config":{"name":"time-slicing-config","default":"any"}}}}'
```

### Step 3 · Restart the device plugin

Delete the plugin pod. The DaemonSet creates its replacement.

```bash
kubectl delete pod -n gpu-operator -l app=nvidia-device-plugin-daemonset
```

### Step 4 · Verify

Wait 30 to 60 seconds. Check the labels and GPU count on the node.

```bash
kubectl describe node | grep nvidia.com/gpu
```

For four replicas, I expect these values.

```text
nvidia.com/gpu.replicas=4
nvidia.com/gpu.sharing-strategy=time-slicing
nvidia.com/gpu.product=NVIDIA-GB10-SHARED
nvidia.com/gpu:     4
nvidia.com/gpu:     4
```

The sharing strategy should be `time-slicing`. Capacity and allocatable resources should each show four slots. Each of my pods still requests `nvidia.com/gpu: 1`.

### Adjusting or disabling time-slicing

Choose one of the following options.

**Change the number of slots.** Edit `replicas` in the ConfigMap. Save the file. Restart the device plugin.

```bash
kubectl edit configmap time-slicing-config -n gpu-operator
kubectl delete pod -n gpu-operator -l app=nvidia-device-plugin-daemonset
```

**Return to exclusive access.** For the policy above, clear the reference to the ConfigMap. Remove that ConfigMap. Restart the plugin.

```bash
kubectl patch clusterpolicy/cluster-policy -n gpu-operator --type merge -p \
  '{"spec":{"devicePlugin":{"config":{"name":"","default":""}}}}'
kubectl delete configmap time-slicing-config -n gpu-operator
kubectl delete pod -n gpu-operator -l app=nvidia-device-plugin-daemonset
```

After either change, repeat the node check in step 4. With exclusive access, the GX10 should advertise one GPU again.

## Memory pressure still belongs to the host

Four slots let Kubernetes schedule a notebook and an inference server together. The next question is what happens when both load a model at the same time. I care most about that brief peak, because it can leave the host too little memory to answer an SSH connection.

I wrote about [three times I lost access to this GX10](/blog/dgx-spark-unified-memory-oom-hardening/). The guard I built for that problem looks for Docker workloads. It cannot stop the MicroK8s pods in this post.
