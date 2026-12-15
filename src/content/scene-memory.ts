// Fixed-camera pilot observations, paired simulation inputs and the two shelf tests.
export const pilotShots = [
  {
    label: 'All visible', target: 'Chess clock', first: 'Missed', revised: 'Present',
    description: 'I could see the clock in ten test photos. YOLO-World missed it in all ten. This is the reference view.',
    change: 'I compared the shelf with this reference. Both versions of my verifier found the clock in all ten views.',
  },
  {
    label: 'Cup hidden', target: 'Top cup', first: 'Hidden', revised: 'Hidden',
    description: 'The detector found the canister in front of the top cup. That gave my verifier a reason to keep the cup in memory.',
    change: 'This case already worked. The new check also found an obstruction. Compare the mug behind the book.',
  },
  {
    label: 'Mug hidden', target: 'Bottom mug', first: 'Removed', revised: 'Hidden',
    description: 'A book hides the mug. The detector missed the book, so my verifier treated the empty detection as a removal.',
    change: 'I checked for new image patches over the mug. The book counted as an obstruction even without a label.',
  },
  {
    label: 'Clock gone', target: 'Clock position', first: 'Unknown', revised: 'Removed',
    description: 'I removed the clock and the canister together. My sharpness check mistook the change next to the clock for blur.',
    change: 'I excluded changed pixels from the sharpness check. The rest of the shelf was sharp enough to confirm the removal.',
  },
] as const;

export const shelfResults = {
  pilot: {
    evidence: 'fixed-camera photos', references: 1, testPhotos: 12, targets: 4,
    detector: 'YOLO-World', verifier: 'comparison against the fixed reference image',
    visibleClockPhotos: 10, visibleClockDetections: 0, visibleClockVerifications: 10,
    originalCorrect: 45, revisedCorrect: 48, decisions: 48, tunedOnTestPhotos: true,
  },
  twins: {
    evidence: 'simulation', checks: 1280, layouts: 16, matchedPairs: { MuJoCo: 88, IsaacSim: 0 },
    example: { simulator: 'MuJoCo', layout: 'PAM01', stop: 'P5', target: 'gelatin box', model: 'Qwen3.5-9B',
      states: ['hidden', 'removed'], qwen: ['removed', 'removed'], homography: ['unknown', 'unknown'], denseGeometry: ['unknown', 'unknown'] },
  },
  retests: {
    evidence: 'new camera views of eight simulated shelf layouts',
    rule: 'Keep the object in memory when the two views fail the alignment check.',
    primary: { removed: 96, kept: 96, still: { found: 66, falseDeletions: 12 }, checked: { found: 51, falseDeletions: 0 }, homography: { found: 53, falseDeletions: 0 } },
    replication: { removed: 64, kept: 64, still: { found: 44, falseDeletions: 6 }, checked: { found: 35, falseDeletions: 2 }, homography: { found: 37, falseDeletions: 1 } },
  },
  note: '/blog/hidden-or-gone/',
  report: '/blog/files/Scene-Memory-Course-Report.pdf',
} as const;
