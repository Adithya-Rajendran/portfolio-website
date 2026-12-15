---
title: "When should a robot look again?"
name: "Robot scene-memory pilot"
summary: "The detector missed the clock in all ten images where it was visible. I built a verifier that compares each new image with a reference view of the shelf."
order: 6
status: active
status_note: "I tested four objects in twelve images from one camera position. I tuned the verifier on those images. Testing on new arrangements comes next."
types: [research, hardware, software]
technologies: ["Python", "NumPy", "OpenCV", "YOLO-World", "DINOv2", "Raspberry Pi"]
role: "Capture tooling, verification, and study design"
started: 2026-09-08
date_precision: month
dates_approximate: false
featured: 2
cover: 12840419b409b9b20e54683e668a4d2a76e26f67-1536x864.jpg
cover_alt: "Four shelf views showing a reference, two occlusions, and a removed chess clock."
cover_caption: "I kept the camera and lighting fixed. I tuned the verifier on these same photos."
problem: "A robot remembers a clock on a shelf. Its detector comes back empty. Did someone take the clock, hide it behind a book or leave it in plain sight?"
approach: "I compare each image with a reference photo. I check that the camera views line up, that the image is sharp enough and that nothing new blocks the object."
highlights:
  - "Built a Raspberry Pi camera rig and software to capture and compare images offline."
  - "Tested four objects in each of 12 photos. I traced every wrong answer to the image that caused it."
  - "Designed a follow-up test that keeps new shelf arrangements separate from the ones I used for tuning."
links:
  - label: "Project repository"
    kind: repo
    url: "https://github.com/Adithya-Rajendran/cmpe249-active-verification"
---
## What the first pilot changed

My verifier made three mistakes in 48 decisions. Twice, a book hid an object and the verifier called it removed. The detector had missed the book, so the obstruction score was zero. The third time, I really had removed the clock. A neighboring object moved too, which threw off the sharpness check. The verifier answered “unknown.”

I added a second way to spot an obstruction. I compare patches in the new image with the reference to find material that wasn't there before. I also mask changed pixels before measuring sharpness.

That took the score from 45/48 to 48/48 on the same photos. Each photograph contributes four decisions, one per object. The score tells me I fixed those examples. I still need a fresh shelf arrangement to measure how well the changes generalize.

The public pilot notes show examples and explain the changes. Raw captures and the full analysis table are currently local.

## The next experiment

I’ll keep the verifier fixed and try it on shelf arrangements it hasn’t seen. One method will check views in a fixed order. Another will choose a view from the geometry of the scene. I’ll give both the same number of chances to look.

I’ll count false removals, how often the verifier can make a decision and how many views it needs. That gives me a baseline before I try a learned ranking model.

The camera arm in the Fabrication Bay illustrates this next experiment. The pilot used one fixed camera. A replay can estimate camera travel, but I’ll need a physical robot to measure navigation performance and battery use.

## Evidence sources

[First real pilot notes](https://github.com/Adithya-Rajendran/cmpe249-active-verification/tree/ab4d7131d334b0675a5443256af75a14feae5a4f/notes/2026-10-17-first-real-pilot.md)

[Experiment protocol](https://github.com/Adithya-Rajendran/cmpe249-active-verification/tree/ab4d7131d334b0675a5443256af75a14feae5a4f/docs/EXPERIMENT_PLAN.md)
