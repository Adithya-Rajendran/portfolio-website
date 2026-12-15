---
title: "Running GUI apps in LXD containers"
description: "I wanted an app in an Ubuntu container to open a window on my usual desktop. Here’s the LXD profile I use and how I check each display connection."
published: 2026-03-26
revised: 2026-12-14
tags: [homelab, containers, linux]
image: d5e5152a4f2bc658be68828b859db0fc6bc5e8ec-1200x630.jpg
image_alt: "Running GUI apps in LXD containers. An engineering note by Adithya Rajendran."
takeaways:
  - "Two LXD proxies connect the container to my Wayland and Xwayland sockets. The GPU device handles rendering."
  - "Check the user IDs, GPU group and display paths before you create the profile."
  - "I use this setup for tools I trust. The container can connect to my desktop, and other users in it can reach the display sockets."
changelog:
  - date: 2026-12-14
    kind: update
    note: "Moved the permissions and display checks ahead of the profile. Added checks for the first login and kept the downloadable YAML unchanged."
  - date: 2026-10-25
    kind: correction
    note: "Added a downloadable profile, documented the missing host-version record, and explained container-side 0777 socket permissions. The profile is unchanged; no new compatibility test is claimed."
next: my-homelab
next_reason: "I use LXD elsewhere in the rack, too. Three Raspberry Pis keep my provisioning tools running while I rebuild the cloud."
projects: [homelab]
---
I wanted Antigravity to open next to my other windows. I also wanted to be able to throw away its entire development environment without picking through the packages on my desktop.

I could put the application in an LXD container easily enough. Getting a window out of it was the interesting part.

## How the window gets to my desktop

On my desktop, a Wayland application talks to the compositor through a Unix socket. An application that uses X11 talks to Xwayland through a different socket. Neither path exists in a new container.

I could have run a second desktop over VNC or RDP. SSH forwarding would have covered X11. What I wanted was one desktop with both kinds of windows.

I use an LXD `proxy` device for each display connection. The application connects to a socket in the container. LXD relays that connection to the host. This lets me share the two connections without mounting my whole runtime directory.

## Before you use the profile

**Use this profile only in a trusted, single-user container.** The display connections let applications interact with the host desktop. X11 clients can sometimes see or affect other windows. The profile also gives applications access to the GPU.

The two sockets in `/mnt` use mode `0777`. Other users who can reach that directory can connect to them. The private permissions on `/run/user/1000` do not restrict access through `/mnt`.

### Environment assumptions

I used an Ubuntu 24.04 container. My original notes don’t include the host OS, LXD version, compositor or driver version. Record those details if you try this on a different desktop.

On the **host**, run these checks from a terminal in the desktop session.

```bash
id
printf '%s\n' "$XDG_RUNTIME_DIR" "$WAYLAND_DISPLAY" "$DISPLAY"
ls -l "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" /tmp/.X11-unix/
```

Compare the output with the values in my profile.

- My desktop user has UID 1000 and GID 1000. These are the host credentials for the proxies.
- Wayland uses `/run/user/1000/wayland-0`.
- Xwayland uses display `:1`. Its socket is `/tmp/.X11-unix/X1`.

In the **container image**, check the UID of `ubuntu` and the group IDs for `video` and `render`. My example uses UID 1000 and GPU group ID 44. The GPU group belongs to the container. It can differ from the host group.

If your values differ, update the paths and IDs in the profile before you create it. Keep the names in the script, the proxy devices and the login environment consistent.

## The profile

[Download gui-lxd-profile.yaml](../assets/files/8b46b93f83223a11d762796f2775bb697b0a94ce.yaml). I’ve included the same file here so you can see what runs on the first boot.

```yaml
config:
  security.nesting: "true"
  cloud-init.user-data: |
    #cloud-config
    package_update: true
    packages:
      # Desktop integration and session management
      - dbus-user-session
      - xdg-utils
      - x11-utils
      # Core graphics and hardware acceleration drivers
      - libgl1
      - libgl1-mesa-dri
      - libegl1
      - mesa-vulkan-drivers
      # Wayland rendering base
      - libwayland-egl1
      # Base typography (prevents invisible text in headless containers)
      - fontconfig
      - fonts-liberation
      - fonts-ubuntu
    write_files:
      - path: /usr/local/bin/setup-gui-sockets.sh
        permissions: "0755"
        content: |
          #!/bin/bash
          uid=1000
          gid="$(getent passwd ${uid} | cut -d: -f4)"
          run_dir="/run/user/${uid}"
          tmp_dir="/tmp/.X11-unix"
          mkdir -p "${run_dir}" && chmod 700 "${run_dir}" && chown ${uid}:${gid} "${run_dir}"
          mkdir -p "${tmp_dir}" && chmod 1777 "${tmp_dir}"
          if [ -S /mnt/wayland-0 ] && [ ! -e "${run_dir}/wayland-0" ]; then
            ln -s /mnt/wayland-0 "${run_dir}/wayland-0"
          fi
          if [ -S /mnt/X1 ] && [ ! -e "${tmp_dir}/X1" ]; then
            ln -s /mnt/X1 "${tmp_dir}/X1"
          fi
      - path: /etc/systemd/system/setup-gui-sockets.service
        content: |
          [Unit]
          Description=Link GUI sockets from /mnt to runtime dirs
          After=local-fs.target
          [Service]
          Type=oneshot
          ExecStart=/usr/local/bin/setup-gui-sockets.sh
          [Install]
          WantedBy=multi-user.target
      - path: /home/ubuntu/.profile
        append: true
        owner: "ubuntu:ubuntu"
        defer: true
        content: |
          export WAYLAND_DISPLAY=wayland-0
          export XDG_SESSION_TYPE=wayland
          export QT_QPA_PLATFORM=wayland
          export DISPLAY=:1
          export XDG_RUNTIME_DIR=/run/user/1000
    runcmd:
      - systemctl daemon-reload
      - systemctl enable --now setup-gui-sockets.service
      - usermod -a -G video,render ubuntu
description: GUI applications with host display integration
devices:
  gpu:
    type: gpu
    gid: 44
  wayland_socket:
    type: proxy
    bind: container
    connect: unix:/run/user/1000/wayland-0
    listen: unix:/mnt/wayland-0
    security.uid: "1000"
    security.gid: "1000"
    mode: "0777"
  xwayland_socket:
    type: proxy
    bind: container
    connect: unix:/tmp/.X11-unix/X1
    listen: unix:/mnt/X1
    security.uid: "1000"
    security.gid: "1000"
    mode: "0777"
```

## How it works

### Devices

The `listen` path is where the application connects inside the container. The `connect` path is the socket on the host. I provide both display paths because an Electron app can fall back to X11 in a Wayland session.

If the proxy reports `EACCES`, check `security.uid` and `security.gid` against the desktop user’s IDs. Those options specify the proxy’s credentials. The socket has separate ownership and permission settings. The [LXD proxy reference](https://canonical.com/lxd/docs/latest/reference/devices_proxy/) describes both sets of options.

### Packages

I use cloud-init to install the Mesa graphics libraries, D-Bus utilities and fonts. The GPU device gives the container access to hardware. The application still needs the right libraries to use it.

If you use an NVIDIA GPU, check the runtime requirements for your LXD version. My Mesa package list alone does not supply the NVIDIA runtime.

### The socket setup script

LXD puts the sockets in `/mnt`. Most applications look for them elsewhere. At boot, a systemd service creates the runtime directories and links each socket to the path the application expects.

The script sets the mode of `/run/user/1000` to `0700`. Only the owner can enter that directory. If a window never appears, I check the links before I change any graphics settings.

### Environment variables

The login shell reads `.profile`. On my machine, `WAYLAND_DISPLAY` selects `wayland-0` inside `XDG_RUNTIME_DIR`. For an X11 client, `DISPLAY=:1` selects `X1`. I also set `QT_QPA_PLATFORM=wayland` for Qt applications.

## Using the profile

On the **host**, save your copy as `gui.yaml`. Create the profile.

```bash
lxc profile create gui < gui.yaml
```

Launch the container with both profiles. The default profile supplies the usual network and storage devices in my setup.

```bash
lxc launch ubuntu:24.04 ai-dev --profile default --profile gui
```

Wait for cloud-init to finish.

```bash
lxc exec ai-dev -- cloud-init status --wait
```

If cloud-init reports an error, correct it before you continue. Open a login shell as `ubuntu`.

```bash
lxc exec ai-dev -- su --login ubuntu
```

Inside the **container**, check the two links. If you changed the socket names, use your names in these commands.

```bash
ls -l "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" /tmp/.X11-unix/X1
xdpyinfo | head
```

My links point to `/mnt/wayland-0` and `/mnt/X1`. The `xdpyinfo` output identifies the X display. It checks only the X11 connection.

Install your application in the container. Start it as `ubuntu`. Check that the window appears on the host desktop.

## Caveats

I left audio out of this profile. Clipboard behavior also depends on the compositor and the display protocol. If you need the clipboard, test it with the application you plan to use.

The part I like is how ordinary the finished setup looks. The window sits next to the rest of my work. When I’m done with the experiment, all its packages are still in the container.
