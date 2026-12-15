---
title: "Kubernetes cluster with NFS and OIDC"
name: "Kubernetes cluster"
summary: "I built a three-node Kubernetes cluster at home to test who could sign in and where applications kept their data."
order: 3
status: completed
types: [infrastructure]
technologies: ["Kubernetes", "NFS", "Okta OIDC"]
role: "Built and configured the cluster in my homelab"
started: 2024-01-01
ended: 2025-12-31
date_precision: year
dates_approximate: true
quiet: true
cover: d7a7285e833b459e195bf5eb5cff66de0ca12aba-1536x1024.webp
cover_alt: "Three small black computers in a row on a dark shelf, linked by orange cables."
cover_caption: "Illustration"
highlights:
  - "Connected Kubernetes to Okta with OpenID Connect (OIDC)."
  - "Configured access controls and persistent storage on a network file system (NFS)."
parameters:
  - label: "Nodes"
    value: "3"
  - label: "Identity"
    value: "Okta OIDC"
  - label: "Persistent storage"
    value: "NFS"
---
The cluster gave me two separate questions to work through. How does Kubernetes recognize a user who signs in through Okta? Where does an application find its files after a pod moves to a different node?

I used OIDC for the first part and NFS for the second. The identity provider handles sign-in. The storage lives outside the individual pods.

My records cover the configuration. To assess CIS Level 1 compliance, I would need a scan tied to that version of the cluster. To measure downtime, I would need to monitor requests during an upgrade.
