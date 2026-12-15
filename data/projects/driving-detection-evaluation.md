---
title: "Evaluating detectors on driving scenes"
name: "Driving detection study"
summary: "Which version of YOLO26m did better on KITTI? The answer flipped when I let a box keep more than one label. Average precision rose from 26.20 to 27.80."
order: 5
status: completed
status_note: "Completed CMPE 249 course study, October 2026."
types: [research, software]
technologies: ["Python", "PyTorch", "Ultralytics", "pycocotools", "TensorRT", "Jetson Orin Nano"]
role: "I wrote the evaluator, ran the comparisons and measured latency on a Jetson Orin Nano."
started: 2026-01-01
ended: 2026-01-01
date_precision: year
dates_approximate: false
featured: 1
cover: 24224f397bb32cf609f4c2a7b4520d12ec46eb3c-2160x1440.png
cover_alt: "Multi-label NMS improves AP by 1.60 points over single-label NMS and 0.90 over the NMS-free head, with paired 95% bootstrap intervals."
cover_caption: "YOLO26m, KITTI validation, 640 px, four classes. Paired 95% bootstrap intervals, 300 image-level resamples."
problem: "I wanted to know whether the difference came from the detector or from the way I turned its predictions into boxes."
approach: "I built one evaluator for the datasets, mapped the class names and handled regions the benchmark ignores. I ran both heads on the same images, then timed inference on a Jetson Orin Nano."
outcome: "On 3,769 KITTI frames, single-label NMS trailed the NMS-free head by 0.70 AP. Multi-label NMS led it by 0.90 AP."
highlights:
  - "Kept the YOLO26m checkpoint, 640 px input and four mapped classes fixed."
  - "Estimated the uncertainty in each difference with 300 paired resamples of the images."
  - "Compared results on COCO, KITTI and nuImages. I measured inference time separately on an 8 GB Jetson Orin Nano."
parameters:
  - label: "KITTI validation frames"
    value: "3,769"
  - label: "nuImages sample"
    value: "3,000 frames"
  - label: "Inference hardware"
    value: "Jetson Orin Nano 8 GB"
results:
  - metric: "Multi-label vs single-label NMS"
    value: "+1.60 AP points"
    note: "YOLO26m, KITTI val, 640 px, four mapped classes; paired bootstrap 95% CI +1.29 to +1.93, 300 resamples."
  - metric: "Multi-label NMS vs NMS-free"
    value: "+0.90 AP points"
    note: "Same KITTI protocol; paired bootstrap 95% CI +0.57 to +1.15, 300 resamples. Speed is evaluated separately."
links:
  - label: "Read report (PDF)"
    kind: paper
    file: "fc41d42d9b66390887e20ff239a1361e55975238.pdf"
  - label: "Evaluation code and artifacts"
    kind: repo
    url: "https://github.com/Adithya-Rajendran/HW1-2D-Detection"
---
## What I changed

The detector can give one box a score for several classes. With single-label non-maximum suppression (NMS), only the highest-scoring class for that box survives the first cut. Multi-label NMS lets more than one class through.

I changed that setting and ran the same images through the evaluator again. The gain was 1.60 points of average precision (AP). That was enough to change which head came out ahead, without changing the trained weights.

## What ran faster on the Jetson

On the Orin Nano, YOLO26m's NMS-free head took **15.6 ms** per frame at the median. The single-label NMS head took **18.0 ms**. Of the 2.4 ms gap, 1.9 ms came from post-processing.

I timed 500 KITTI frames with TensorRT FP16, one image per batch. I used a 640 px input and a confidence threshold of 0.25.

I haven’t timed multi-label NMS yet. That’s the comparison I’d want before I chose a configuration for a vehicle. How much time does it cost to keep the extra labels?

## Scope of the result

This result covers four mapped KITTI classes at one input size. The full study also looks at resolution, fine-tuning, gaps in the annotations and transfer from COCO to KITTI and nuImages. Some fine-tuning comparisons use only one run. The vision-language model (VLM) and the detectors differ in both size and pretraining.

Table IX in the October 23 report gives the latency breakdown. I used the GX10 for VLM training and accuracy evaluation. The repository credits the course’s ngdet tutorial and contains my evaluation harness.

## Evidence sources

[Report source and figures](https://github.com/Adithya-Rajendran/HW1-2D-Detection/tree/6e6a020c8556d4ca0e3de06a1d6f5de9f1ed46d6/paper)

[Paired statistical comparisons](https://github.com/Adithya-Rajendran/HW1-2D-Detection/tree/6e6a020c8556d4ca0e3de06a1d6f5de9f1ed46d6/results/paired)
