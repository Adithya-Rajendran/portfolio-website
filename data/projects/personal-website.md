---
title: "Arcadia Station, a portfolio in orbit"
name: "Arcadia Station"
summary: "I built an orbital robotics lab for my portfolio. The six rooms, station model and 30 drawings share a set of dimensions. You can test the design by taking a solar wing offline."
order: 4
status: active
role: "I set the design brief, directed the 3D build and tested the site. I used AI to develop the models, code and drawings."
types: [software]
technologies: ["Blender", "Cycles", "Python", "Three.js", "TypeScript", "Solid", "Cloudflare Workers"]
problem: "Could the view from a room agree with the drawing of that room? I wanted to be able to follow a detail all the way from an orbit calculation to a window."
approach: "I sized the wheels for roughly one g at the floor. I built each room inside a pressure module and cut the plans directly from the 3D geometry."
outcome: "Each exhibit opens a project or a field note at its own address. The same text, figures and links work with JavaScript off."
highlights:
  - "The laboratory has six pressure modules, two rotors and a stationary docking spine."
  - "The design package includes a STEP assembly, editable DXF plans and sections, and the inputs behind the calculations."
  - "Blender Cycles bakes the room lighting. The browser can stream sharper textures as frame time and bandwidth allow."
parameters:
  - label: "Design study"
    value: "Revision A"
  - label: "Deck radius"
    value: "224 m"
  - label: "Spin rate"
    value: "2 rpm"
  - label: "Drawing set"
    value: "19 + 11 sheets"
links:
  - label: "GitHub repository"
    kind: repo
    url: "https://github.com/Adithya-Rajendran/portfolio-website"
---
## Start with the floor

At two revolutions per minute, a floor 224 meters from the axis moves at nearly 47 meters per second. At rest on that floor you’d weigh about as much as you do on Earth. Take a lift inward and your apparent weight falls. Dock at the center and the visiting ship can stay still relative to the station spine.

The difficult part is crossing from the stationary spine to a rotating spoke. [Drawing AR-103](/station/#ar-103) shows my proposed transfer car. It seals, accelerates and locks onto a hatch in the turning drum. One open question is how to retrieve the car if it loses power between hatches.

## Find room for a crew

The Atrium has space for a projection table, a rover and two galleries. Where do 48 people sleep? I put 47 berths on the crew decks and one in the Observation Lounge. A separate service deck gives technicians access to the equipment racks.

The [11 crew and service drawings](/station/#habitat) show where those decks fit. Follow a route between the two lifts. On the main floor you walk around the table. One level down, you can go straight through.

## Look twice at the view

Stand in the Atrium and look straight through the round window. Now look at [the pressure module in section](/station/#ar-105). There’s a lift shaft in the way.

The window is a display. It uses cameras on the hull to keep the horizon steady as the Atrium turns. I enlarged the Moon and adjusted the simulated sunlight for each room.

At 717 km, Earth spans [128° from limb to limb](/station/#ar-301). That angle also sets the longest eclipse in the model.

## Lose a solar wing

Open [the power and cooling controls](/station/#systems). Set “Extra compute” to 100 kW. Select “Lose a solar wing”.

The remaining three wings can run the lab in sunlight. Include the time in Earth’s shadow, though, and the station falls about 44 kWh short each orbit. How much of the experiment can you keep running?

## Bring the experiments aboard

In the Fabrication Bay, the rover opens my [driving detection study](/portfolio/driving-detection-evaluation/). Across the aisle, a robot arm holds a camera over three books and a chess clock. My [scene-memory pilot](/portfolio/robot-scene-memory/) used one fixed camera. The arm illustrates the next experiment. Can a better viewpoint distinguish a hidden object from a missing one?

Above the integration stand, a crane carries Arcadia at one hundredth scale. A 482 m wheel becomes 4.82 m across. The miniature, the [exterior model](/station/) and the assembly drawings all read the same dimensions.

## Watch the robots work

Look to the left of the station model. A scissor lift raises a calibration target. Watch the rover’s camera turn to meet it. The first time I tried that shot on a narrow screen, the lift got in the way. I sampled the camera paths at six aspect ratios and moved the lift to a spot where both cameras could see the target.

The smallest clearance I had to check was up on the Atrium balcony. The cleaner needs to reach the glass, pull its blade back past a post, then reach the next pane. I sampled the motion 15 times a second to check the gap. In the Library, the same test checks whether a scanner can reach all 36 labels on the card catalogue.

## Make the trip optional

In the Library, a drone brings a book to the table. Open it to read [how I kept a GPU server reachable](/blog/dgx-spark-unified-memory-oom-hardening/). While your phone loads the room, it shows a path-traced image from the same viewpoint. You can start reading right away.

If you leave 3D partway through an article, the standard page opens at the section you were reading. It stays in that view until you choose 3D again. I publish each entry as HTML, Markdown and structured data from the same source.

The [verification register](/station/#ar-305) lists the tests still needed. The [design assumptions and calculations](/station/#systems) explain the estimates. Arcadia is an independent concept study developed with AI assistance. The drawings illustrate the idea and have no flight approval.
