---
type: reference
title: The content file of the rooms
depends: []
---
# The content file of the rooms

This reference gives the keys of `public/content.json` that the tests read.

- `rooms.<id>.sub` is `[]` in all rooms except two: the Atrium has `["{name}  ·  {headline}"]` and the Lounge has `["{headline}  ·  {location}"]`.
- `src/content/site.js` fills the two `sub` lines from `profile.json`. It removes a line when it cannot fill a field in it. Without a profile, both are `[]`.
- `src/app/components/Hero.tsx` hides `.sub` when it has no lines. There is no other line of explanation under the headline of a room.
- `rooms.projects.screens.inspect` and `rooms.experience.screens.inspect` are `false`, and their cards have no `cta`. The wall screens of these rooms are not picks, not on the tour and not sources.
- `reader.receiving` (`RECEIVING`) is the word of the receive way. `reader.scanning` is the word of the glyph during the scan of a flat thing.
- `reader.progress` is the name of the bar under the article in `#reader`, and `reader.notes` is the name of the place of the notes.
- `display` holds the words of the display: the verbs `read`, `inspect`, `open`, `write`, `enter`, `stops`, `sealed` and `choose`, the names `catalogue` and `exhibit`, and `hint`.
- `rooms.writing.cue` holds the words of the cue in the Library.
- `rooms.experience.hint` holds the hint of Navigation.
- `agent.enabled` is `true`. With `true`, the page layer loads the agent bridge after the opening of the first room starts, when the browser has no other work. With `false`, the page loads no part of the agent bridge.

## Comms

- `rooms.comms` has `cta` (`GET IN TOUCH  →`) and `bright: true`. With `bright`, `src/app/shell/boot.ts` sets `body.bright`.
- The screens of Comms have the label `COMMS` and two fields that `src/content/site.js` fills.
- `rooms.comms.comms` has `title`, `standby`, `openTo`, `resume`, `opens` and `writeNote`.
- Comms gives three links: `profile.contact.links` and then `profile.resume`.
- The page layer makes `section#comms[data-mode="links"]` with HTML links, `a[target=_blank][rel=noopener]`, with the `aria-label` `"<label>, opens in a new tab"`. The links are `inert` until the field opens.
- The pick `picks.find(p => p.cta)` has the name `CONTACT`, and its verb is `display.open`.
