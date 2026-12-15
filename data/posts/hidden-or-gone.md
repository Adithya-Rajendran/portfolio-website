---
title: "Would you erase the box?"
description: "I hid a box behind a panel, then removed it. The images matched pixel for pixel. The model told me the box was gone both times."
published: 2026-12-15
tags: [robotics, perception, simulation]
image: 2b282f1f2ef3c0cf906652e2a26d56a5dd33a104-1200x630.jpg
image_alt: "Would you erase the box? A field note on robot perception by Adithya Rajendran."
takeaways:
  - "In 88 pairs of MuJoCo images, the pixels matched even though the object was present in only one image."
  - "An extra camera alignment check prevented 12 false deletions in one test. It also missed 15 more real removals."
projects: [robot-scene-memory]
next: dgx-spark-unified-memory-oom-hardening
next_reason: "Another decision with a cost on both sides. When should I stop a model load to keep a machine reachable?"
---
My first clue was a chess clock. I could see it in ten photos of my shelf. The detector missed it in all ten.

That was a problem with the detector. A book on the same shelf gave me a harder problem. When the book covered another object, my code sometimes decided I’d taken that object away. What could a better detector have seen through the book?

## Change one thing

For my robotics project at San José State, I built a way to ask that question in simulation. I could put the camera back in the same place, keep the obstruction still and change just one thing.

Find the box inside the yellow outline on the left. In the middle image, a panel hides it. In the last image, I removed the box and left the panel alone.

![A gelatin box sits on a simulated shelf. The next two views show the same panel, once with the box behind it and once without.](../assets/images/81809825c41b9b497a2ec74db8e9e70b6ffa7db2-2032x1160.png "MuJoCo shelf PAM01, camera stop P5. The two return views match at every pixel.")

The figure uses YCB object models by Berk Calli and colleagues from the BOP collection of YCB-Video models ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).

I gave Qwen3.5-9B the reference image, the location of the box and **one** return view at a time. It said “removed” twice. That answer was right once. In the other case, a robot following that advice would forget a box that was still on the shelf.

Two methods that compared the geometry of the images answered “unknown” both times. I’d rather have the robot ask for another look here.

## Count both kinds of mistakes

I ran 1,280 checks across 16 layouts in MuJoCo and Isaac Sim. I found 88 pairs of identical return images in MuJoCo. I found none in Isaac Sim.

The easy explanation for a false deletion is that something blocked the camera. That explanation failed for 47 of Qwen’s 51 false deletions. The whole target was visible. With a different model, STILL, all 36 false deletions involved a partly or completely hidden target.

I needed to check the two models separately. A rule that helps one can miss the other’s failure entirely.

## What zero cost me

I tested a rule on new camera views of eight shelf layouts. Before I let STILL report a removal, I checked whether the two camera views lined up. If the alignment check failed, I kept the object in memory.

In the first set of 192 views, the target stayed in place 96 times. I removed it for the other 96. Without the check, STILL erased 12 objects it should have kept. With the check, it erased **zero**.

That zero was expensive. The check cut the number of real removals it found from 66 to 51. A simpler method that aligns a flat surface, called a homography, found 53 and made no false deletions.

On a second set of views, the same check cut false deletions from six to two. It also cut real removals found from 44 to 35 out of 64.

## What I’d ask the robot to do

If the camera can’t see behind the panel, keep the last known location and mark it as uncertain. Move to a viewpoint that exposes that part of the shelf. Then check again.

That last step is a proposal. I tested decisions on recorded images. I haven’t shown that a mobile robot can pick a good next view or get there in time.

The [report (PDF)](../assets/files/85d46a673fd24df204dd3a747ca90e479da75b49.pdf) describes the setup. You can check the [identical pairs](https://github.com/Adithya-Rajendran/cmpe249-active-verification/blob/561bbbf7c17a7658a0355c507715c4d5d0d687b2/paper/evidence/still-exact-pairs.csv) and the [counts for both sets of camera views](https://github.com/Adithya-Rajendran/cmpe249-active-verification/blob/561bbbf7c17a7658a0355c507715c4d5d0d687b2/paper/evidence/retests/level-shelf/counts.csv).
