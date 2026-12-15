---
title: "Gmail filter with an experimental spam classifier"
name: "Gmail spam filter"
summary: "A spam classifier scored 99.55% on one test and still flagged 15 legitimate messages. My Gmail tool shows a report by default and leaves labeling up to the user."
order: 1
status: completed
status_note: "I revised the training pipeline in October 2026. The saved accuracy result is from the August 2025 notebook."
types: [software]
technologies: ["Python", "Gmail API", "scikit-learn", "TF-IDF", "Logistic regression", "ComplementNB", "Docker"]
role: "Original filter with a student team in 2022, classifier and evaluation in 2025–26"
started: 2022-12-01
ended: 2026-10-03
date_precision: month
dates_approximate: false
cover: 6fe542e74604f9d619cf2856d74d17a377efd37b-1536x1024.webp
cover_alt: "A wooden mail-sorting cabinet; a robotic gripper pulls one orange envelope from its slot."
cover_caption: "Illustration"
highlights:
  - "Built a Dockerized Gmail API filter with a student team in 2022."
  - "Added a text classifier and compared models across six public email sources."
  - "Used a validation set to choose a threshold for the desired precision."
lessons:
  - "A random split can put mail from the same source in both training and testing. A new inbox can look quite different."
  - "For an inbox, I want to count the legitimate messages a filter would hide."
next_steps:
  - "Publish the notebook outputs, the hashes for each split and the threshold selection method. Include examples of false positives."
parameters:
  - label: "Current data sources"
    value: "6 public email corpora"
  - label: "Current split"
    value: "60 / 20 / 20"
  - label: "Default action"
    value: "Report only"
results:
  - metric: "2025 CEAS-08 MLP accuracy"
    value: "99.55%"
    note: "Historical run: 7,831 held-out messages; one unseeded stratified split, no baseline. Not current or live-inbox performance."
  - metric: "2025 legitimate mail flagged"
    value: "15 / 3,462"
    note: "False positives in that same saved CEAS-08 test split."
  - metric: "2025 spam missed"
    value: "20 / 4,369"
    note: "False negatives in that same saved CEAS-08 test split."
links:
  - label: "Current repository"
    kind: repo
    url: "https://github.com/Adithya-Rajendran/Gmail-Filter"
---
## From sender rules to a classifier

In December 2022, my team built a filter that checked the sender against a blocklist. I later added a classifier to answer a different question. Could the text of a message tell me enough to flag spam from a sender I’d never seen?

## October 2026 evaluation pipeline

I combined six public email sources and removed exact duplicates. I stratified the messages by source and label and split them into training (60%), validation (20%) and test (20%) sets. I fixed the random seed so I could repeat the split.

I used TF-IDF to turn each message into a vector of word weights. The notebook compares logistic regression with ComplementNB and includes an optional multilayer perceptron (MLP). I choose the decision threshold on the validation set.

The README reports results on a random split and on a source kept out of training. The revised notebook has no saved output cells. I also want to verify that the held-out source played no part in choosing the threshold.

## The August 2025 result

The [saved 2025 notebook](https://github.com/Adithya-Rajendran/Gmail-Filter/blob/2e90bf4ae9b13ec3474ce5df1015ad3256795001/train-model.ipynb) records a TF-IDF model with 5,000 terms and an MLP with hidden layers of 100 and 50 units. I used a stratified 80/20 split of CEAS-08 without a fixed random seed.

Of the 7,831 test messages, 35 went into the wrong group. The classifier flagged 15 legitimate messages and missed 20 spam messages.

That works out to 99.55% accuracy for that split. It tells me very little about how many important emails I’d have to rescue from my own inbox today.

## Evidence sources

[2025 notebook with saved results](https://github.com/Adithya-Rajendran/Gmail-Filter/blob/2e90bf4ae9b13ec3474ce5df1015ad3256795001/train-model.ipynb)

[October 2026 training pipeline](https://github.com/Adithya-Rajendran/Gmail-Filter/blob/8d255114c5369e50a63d66cee5c5b8dcc825d972/train-model.ipynb)
