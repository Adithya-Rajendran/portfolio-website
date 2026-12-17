---
type: reference
title: The controls of the site
depends: [docs/reference/station-model.md, docs/reference/room-files.md]
---
# The controls of the site

This reference gives the controls for orbit, the rooms and the drawings.

## On the standard page

The mark at the top left opens the home page.

After `Exit 3D`, the site shows the standard page until you select a 3D view again.

- `Menu` gives the links to `Projects`, `Writing`, `About`, `Experience` and `Station plans`.
- The link to `Contact` is next to `Menu`.
- The arrow keys move the focus between the links.
- `Escape` in the open menu closes it and gives the focus back to `Menu`.
- The current link has `aria-current="page"` or `aria-current="location"` for a page in its section.
- `Explore in 3D` opens the room of a page or the article in that room.
- `Read in 3D` opens the project in the reader in Fabrication.
- `Orbit in 3D` on the standard home page starts the view of the full station in motion.
- `Try the robot demo` opens [the camera and the clock](#the-clock-in-fabrication).
- On the home page, `Inspect in 3D` on a project gives the focus to its exhibit in Fabrication.
- The title of the same project opens its article.
- After an example in 3D, the browser control `Back` opens the same list of projects.
- If you used `Enter` to open the example, the same link has the focus.
- A link to an article on the standard page opens the article on the standard page.

## From orbit

| Control | Result |
|---|---|
| `Enter station` | The 3D view in the Atrium. |
| A marker on the station | The Atrium, Fabrication or the Library in 3D. |
| `See my work` | The projects on the same page. |
| A drag on the 3D view | A change of camera angle. |
| `Pause station movement` | A stop of the camera and spin until the next press. |
| `Exit 3D` | The standard home page with the image of the station. |
| `Station plans` | [The station model and drawings](station-model.md). |

## While a room loads

- Each name at a door opens that room in 3D.
- The arrow and the name of the room at the top left give a link back to the Atrium.
- A marker on an exhibit gives its name and selects it for the first frame of the room.
- The close button, `Escape` or a click outside the controls gives the list of markers again.
- `Read entry` opens the job or school on the standard page.
- `All notes` opens a list above the table. A link in this list opens the note before the room loads.
- If the list cannot load, `Open reading list` gives the standard page.
- `Read project` opens the article in the reader before the 3D model loads.
- In Fabrication, `Read detector study` and `Read robot pilot` open the two articles.
- In the Library, `The missing box` opens the note on the test of the camera.
- `Why boot failed` opens the section on a machine that starts without an address.

## In a room

| Control | Result |
|---|---|
| `Exit 3D` | The standard project page if the address names an exhibit, or the standard page of the current address. |
| `Rooms` | The dialog with the tabs `All rooms`, `This room` and `Settings`. |
| `All rooms` | Links to the six rooms. The mark `Here` gives the current room. |
| `This room` | The picks of the room, also those without a marker, and the facts of the room. |
| `Settings` | The camera view, the object labels and [the texture quality](room-files.md#texture-quality). |
| `Station sounds` | A switch for the music of each room and the sounds of the controls, doors and drone. The initial state is `Off`. |
| `Object labels` | A switch to show or hide the markers. |
| The mark at the top left | The full view of the Atrium. |
| `Lobby` | The Atrium. |
| `Back to orbit` | The view of the exterior of the station. |
| A drag on an exhibit in focus in Fabrication | A change of angle around the exhibit in the limits of the camera. |
| A second click on that exhibit | The project in the reader. |

`ArrowLeft` and `ArrowRight` change the tab.

`ArrowDown` on a tab gives the focus to the first control of that tab.

A click outside the dialog or `Escape` closes it.

The sounds stop when you read an article or when the page is not active.

After 9500 ms without an action in the room, the browser stops the sounds until the next action.

## The doors and the hologram in the Atrium

The two doors give access to the other five rooms.

| Position | Link or marker | Result |
|---|---|---|
| Left door | `Projects` | Fabrication, with five exhibits. |
| Left door | `Writing` | The Library, with the field notes. |
| Right door | `About` | The observation lounge, with the telescope. |
| Right door | `Experience` | The list of jobs and the education history. |
| Right door | `Contact` | The contact links. |
| Center | `Station design` | The camera moves to [the hologram](#the-hologram-in-the-atrium). |

When the markers are off, `All rooms` gives the same five links.

`This room` gives access to `Station design`.

## The hologram in the Atrium

The hologram shows the model of the station and the controls for its plans.

| Control or area | Result |
|---|---|
| `Read project` | The article on the work to make the site. |
| `Station plans` or `Plans` | The study and the drawings at `/station/`. |
| The data on a small screen | The values of `Floor radius`, `Spin rate` and `Gravity`. |
| `Rooms` on a small screen | The directory with links to the rooms. |
| `Design parameters` on a large screen | The three values of the small view, the orbit height, the diameter of a ring and the number of crew. |
| `Room directory` on a large screen | The mark `Here` at `A01` and links to the other five rooms. |

The large view starts at a width of 920 px and a height of 625 px.

A click outside the controls closes the hologram.

## The Library

The `All notes` marker opens the `Catalogue` above the table.

`Scroll up` and `Scroll down` show when the list is too long for the window.

| Control | Result |
|---|---|
| `Up` or `Down` in the list | A change of focus without a call to the drone. |
| A click or `Enter` on a title | The drone moves to the book on its shelf. |
| `Read now` | The note opens during `Drone en route`. |
| `Read note` or a click on either page of the book | The note opens at `Note delivered`. |
| A second `Enter` on the current title | The note opens, also during `Drone en route`. |
| The close button or `Escape` in the reader | The list with the same title in focus. |
| A touch on the current title on a small screen | The full list in place of the one title. |

With reduced motion, the note is available at once.

## The tour in Fabrication

The button with the full count of projects opens the list.

`Previous room stop` and `Next room stop` move the focus between the five exhibits.

The door to the Atrium has a different marker.

The number between these buttons gives the current stop and the number of stops in the room.

| Stop | Marker | Control | Result |
|---|---|---|---|
| 1 | `Detection` | `Flip the result` | `Single label` and `Multi-label` give different results for the same set of images. |
| 2 | `Object memory` | `Find the clock` | [The camera and the clock](#the-clock-in-fabrication). |
| 3 | `Local AI` | `Compare runs` | `Model and server` gives the results of 18 tasks for each of 7 tests. |
| 4 | `Homelab` | `Boot the lab` | A model of 7 machines shows the start sequence. |
| 5 | `Arcadia` | `Test gravity` | The speed at the floor and the value in `g` change with the spin. |

`Back to model` closes the dialog with the project in focus.

A click on the background closes the dialog.

`Project room` in the reader or the dialog gives the view of the five exhibits.

`All projects` in a project article opens the full list in the reader.

On a small screen, `Room` gives the view of the exhibits.

At a width below 320 pixels, `Projects` opens the full list.

If you select `Exit 3D` during a change of section, the standard page opens at the new section.

If you select `Exit 3D` in the camera article, the standard page shows the same image of the shelf.

`Read project` opens the article for that exhibit.

### Controls of the examples

| Example | Control | Result |
|---|---|---|
| `Flip the result` | `Multi-label` | The difference in `AP` changes from `−0.70` to `+0.90`. |
| `Compare runs` | `Previous setup` or `Next setup` | The model shows the minimum free memory for the current test. |
| `Compare runs` | `Fastest` | The test with the minimum value of `Median` for one task. |
| `Compare runs` | `Most fixes` | The test with the minimum value of `Median` of the two tests with 13 fixes. |
| `Compare runs` | `Most free RAM` | The test that kept the most memory free. |
| `Boot the lab` | `3 Pis`, `Juju` and `OpenStack` | In this sequence the number of active machines goes from 0 to 3, 4 and 7. |
| `Boot the lab` | `Rebuild cloud` | One machine starts without an address. |
| `Boot the lab` | `Juju controller` | The message shows that the failure starts before `Juju` can use the machine. |
| `Boot the lab` | `Switch port` | All 7 machines start with the correct port setting. |
| `Boot the lab` | `Restart` | The example goes back to 0 active machines. |
| `Test gravity` | `Spin rate` | The spin changes between 0 and 2.4 `rpm`. |
| `Test gravity` | `Design speed` | The spin goes to 2 `rpm`. |
| `Test gravity` | `Pause dots` or `Move dots` | The marks on the two rotors stop or move. |
| `Test gravity` | `Gravity · AR-301` | The drawing for the speed and the gravity at the floor. |
| `Test gravity` | `Separate rings` | The two rotors move apart and the link goes to `AR-102`. |
| `Test gravity` | `Fold wings` | The model folds the solar wings and the link goes to `AR-303`. |

## The clock in Fabrication

The project `Object memory` has a 3D example with a wall between the camera and the clock.

The test in the article used 12 images from one fixed camera position.

| Control | Result |
|---|---|
| `Find the clock` | The dialog `Is the clock gone?` opens at `View A` with the clock out of view. |
| `Move camera` | The camera goes to `View B`, where the full clock shows. |
| `Camera position` | A drag or the arrow keys move the camera between the two views. |
| `Home` or `End` on `Camera position` | The camera goes to `View A` or `View B`. |
| `Reset view` | The camera goes back to `View A`. |

The number in % gives the part of the clock in view, from 0% to 100%.

`Can you spot the clock?` opens the test data.

| View | Result |
|---|---|
| `Real photos` | Four images from the shelf show the initial results and the effect of a change to the code. |
| `Hidden box` | The two images from the 3D model have the same pixels with the box in position or with the box removed. |
| `Retest` | The visitor can compare the number of errors with and without the check of the camera position. |
| `3D view` | The camera goes back to the model. |

## Keys of a room

| Where | Keys | Result |
|---|---|---|
| The group of picks | `Tab` | The focus goes to one button of the group. |
| The group of picks | The arrow keys | The focus moves by position on the screen. |
| The group of picks | `Home`, `End` | The focus goes to the first or last pick. |
| A button of a pick | `Enter`, `Space` | The first press selects the pick and a second press can open its article. |
| The links of the rooms | `ArrowUp`, `ArrowDown` | The focus goes to a different link. |
| The room | `V` | The camera changes between the full view and the close view. |
| The room | `ArrowLeft`, `ArrowRight` | The tour goes to a different stop. |
| An object in focus | `Enter` | The reader opens the article if the object has one. |
| The room | `Escape` | The page goes back one step. |
| The dialog | `Escape` | The dialog closes. |

The room does not use the keys of the dialog or of a field for text.

## The station page

- `Skip to design` goes to the start of `#guide`.
- The six room names on the first drawing link to the floor plans.
- `/station/#ar-201` opens the drawing of the Atrium.
- `Enlarge` opens the drawing viewer.
- A click outside the drawing closes the viewer.
- After a visit from a room, a click at the edge of the station page opens that room again.
- The list has 19 drawings in the main set and 11 in the crew set.
- `/station/#ar-400` opens the list of crew drawings.
- Each drawing has links to the SVG file, the page in the PDF and the full PDF of its set.
- In the drawing viewer, `+` and `-` change the size and `0` gives the first size.
- At the first size, the left and right arrow keys change the drawing.
- At an increased size, the arrow keys move the view on the drawing.
- In the 3D viewer, a drag or the arrow keys move the camera around the station.
- The keys `+` and `-` change the distance to the model.
- The list of assemblies and the markers on the cabins give the links to the drawings and rooms.
- The drawings are available if the 3D model does not load.
- `Spin`, `Labels`, `Separate` and `Reset` control the view of the assembly.
- The controls for the study change the spin, power and heat values of the model on the page.
- The tests include the station without one solar wing or without one radiator.
