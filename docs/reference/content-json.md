---
type: reference
title: The content file of the rooms
depends: [docs/reference/agent-tools.md]
---
# The content file of the rooms

This reference gives the keys of `public/content.json` that the tests read.

- `rooms.<id>.sub` gives the lines of text below the headline of each room.
- `src/content/site.js` fills `{headline}` and `{location}` in the Lounge from `profile.json`.
- Without the profile, the Atrium and the Lounge have no `sub` lines.
- The Atrium has three picks. `rooms.lobby.hologram` gives the station design. The two doors give the rooms of each ring.
- `rooms.projects.exhibits` gives the slugs for the five models in Fabrication.
- `rooms.projects.cta` uses the full count of projects, also those without a model.
- The catalogue on the Library table opens the list of articles. `rooms.writing.screens.list` gives the text on its cover.
- `src/app/components/Hero.tsx` hides `.sub` when it has no lines. There is no other line of explanation under the headline of a room.
- In all other rooms, `screens.list` is empty. Navigation uses `rooms.experience.stations` for the models on the orrery.
- `reader.receiving` (`RECEIVING`) is the word of the receive way. `reader.scanning` is the word of the glyph during the scan of a flat thing.
- `reader.progress` is the name of the bar under the article in `#reader`, and `reader.notes` is the name of the place of the notes.
- `display` holds the words of the display: the verbs `read`, `inspect`, `open`, `write`, `enter`, `stops`, `sealed` and `choose`, the names `catalogue` and `exhibit`, and `hint`.
- `rooms.writing.cue` holds the words of the cue in the Library.
- `rooms.experience.hint` holds the hint of Navigation.
- `agent.enabled` controls [the tools for agents](agent-tools.md#webmcp) and the agent bridge of the 3D rooms.
- With `true`, the page layer loads the bridge after the first room opens, when the browser has no other work.

## Comms

- `rooms.comms` has `cta` (`Get in touch`) and `bright: true`. With `bright`, `src/app/shell/boot.ts` sets `body.bright`.
- The plane opens the links and the availability data of the profile.
- `rooms.comms.comms` has `title`, `openTo`, `resume`, `opens` and `writeNote`.
- Comms has a maximum of six links, with the résumé last when the profile has one.
- The page layer makes `section#comms[data-mode="links"]` with HTML links, `a[target=_blank][rel=noopener]`, with the `aria-label` `"<label>, opens in a new tab"`. The links are `inert` until the field opens.
- The pick `picks.find(p => p.cta)` has the name `CONTACT`, and its verb is `display.open`.
