---
title: "When should a robot look again?"
name: "Robot scene-memory pilot"
summary: "The detector missed the clock in all ten images where it was visible. I built a verifier that compares each new image with a reference view of the shelf."
order: 6
status: active
status_note: "The shelf photos come from one fixed Raspberry Pi camera. I ran a separate study on 16 simulated layouts. The moving arm is an illustration."
types: [research, hardware, software]
technologies: ["Python", "NumPy", "OpenCV", "YOLO-World", "DINOv2", "Raspberry Pi", "MuJoCo", "Isaac Sim"]
role: "Solo project. I built the camera rig, wrote the verifier and designed the simulation study."
started: 2026-09-08
date_precision: month
dates_approximate: false
featured: 2
cover: 12840419b409b9b20e54683e668a4d2a76e26f67-1536x864.jpg
cover_alt: "Four shelf views showing a reference, two occlusions, and a removed chess clock."
cover_caption: "One reference and three of the 12 test photos. I kept the Raspberry Pi camera and the lighting fixed."
problem: "A robot remembers a clock on a shelf. Its detector comes back empty. Did someone take the clock, hide it behind a book or leave it in plain sight?"
approach: "I compare each image with a reference photo. I check that the camera views line up, that the image is sharp enough and that nothing new blocks the object."
highlights:
  - "Built a Raspberry Pi camera rig and software to capture and compare images offline."
  - "Tested four objects in each of 12 photos. I traced every wrong answer to the image that caused it."
  - "Ran 1,280 checks across 16 simulated layouts. I measured both false deletions and missed removals."
links:
  - label: "Read the scene-memory report (PDF)"
    kind: paper
    file: "85d46a673fd24df204dd3a747ca90e479da75b49.pdf"
  - label: "Project repository"
    kind: repo
    url: "https://github.com/Adithya-Rajendran/cmpe249-active-verification"
---
## What the first pilot changed

I took one reference photo and 12 test photos. YOLO-World missed the clock in every test photo where it was visible. My verifier compared each view with the reference and recognized the clock in all ten.

My verifier made three mistakes in 48 decisions. Twice, a book hid an object and the verifier called it removed. The detector had missed the book, so the obstruction score was zero. The third time, I really had removed the clock. A neighboring object moved too, which threw off the sharpness check. The verifier answered “unknown.”

I added a second way to spot an obstruction. I compare patches in the new image with the reference to find material that wasn't there before. I also mask changed pixels before measuring sharpness.

That took the score from 45/48 to 48/48 on the same photos. Each photograph contributes four decisions, one per object. The score tells me I fixed those examples. I still need a fresh shelf arrangement to measure how well the changes generalize.

The public pilot notes show examples and explain the changes. Raw captures and the full analysis table are currently local.

## What the camera could never see

I ran the next experiment in MuJoCo and Isaac Sim. For each pair of return views, I kept the camera and the obstruction fixed. I changed whether the object was still there.

In 88 MuJoCo pairs, the two return images matched down to the last pixel. For one shelf, Qwen told me the box was gone in both images. Two geometric methods declined to decide.

In a separate test on new shelf views, I added an alignment check before STILL could delete an object. It prevented 12 false deletions. It also missed 15 removals the model had caught before. The same rule still made two false deletions on the replication set.

[See the two images and what each method decided.](/blog/hidden-or-gone/)

## What I still need to measure

The camera arm in the Fabrication Bay lets you try a different viewpoint. I haven’t tested that motion on a real robot. I want to compare a fixed sequence of views with a method that chooses a view from the shelf geometry. I’ll give both the same number of chances to look.

## Evidence sources

[Report revision with both shelf tests on GitHub](https://github.com/Adithya-Rajendran/cmpe249-active-verification/blob/561bbbf7c17a7658a0355c507715c4d5d0d687b2/paper/Rajendran-counterfactual-scene-memory.pdf)

[First real pilot notes](https://github.com/Adithya-Rajendran/cmpe249-active-verification/tree/ab4d7131d334b0675a5443256af75a14feae5a4f/notes/2026-10-17-first-real-pilot.md)

[Experiment protocol](https://github.com/Adithya-Rajendran/cmpe249-active-verification/tree/ab4d7131d334b0675a5443256af75a14feae5a4f/docs/EXPERIMENT_PLAN.md)
