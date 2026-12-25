# Swarajya — The First Three Forts

Play online at [Swarajya on GitHub Pages](https://shubham-kite.github.io/GameDevelopment/).

A lightweight browser story game inspired by Chhatrapati Shivaji Maharaj's early fort acquisitions. Explore a stylized 3D Sahyadri landscape across Torna, Rajgad and Kondana.

![Gameplay at Torna showing the fort, opposing groups and mounted Mavalas](docs/gameplay.png)

The Three.js scene includes a cinematic opening camera, animated grass and banners, drifting clouds and mist, moving characters, shadows and atmospheric mountain layers. The art is procedural and takes inspiration from the interactive landscapes of [Wayfinder](https://collection.nfb.ca/interactive/wayfinder) and the storybook presentation of [Lusion's My Little Storybook](https://exp-my-little-storybook.lusion.co/).

Each fort has a different ridge outline and stone landmarks. Torna features extended machis, Rajgad includes a raised citadel and lake, and Sinhagad features steep shoulders and reservoirs. These are stylized interpretations of the sites, not surveyed reconstructions. Architectural references include Maharashtra Tourism's pages for [Torna](https://maharashtratourism.gov.in/fort/torna/), [Rajgad](https://maharashtratourism.gov.in/fort/rajgad/) and [Sinhagad](https://maharashtratourism.gov.in/fort/sinhagad/).

Open the gear menu to turn sound on or off, view the fort, or restart the campaign. Wind, birds, footsteps, harvest cues and encounter rhythms respond to gameplay. Audio starts only after you enable it.

Select **View fort** in Settings for a slow aerial view. Move or select **Return to player** in Settings to resume exploration. Expand the **Campaign map** to see all three forts and their ownership markers.

Mounted Mavalas and foot patrols circulate in the courtyard. The timber training pavilion hosts animated warmups. Encounters take place outside the gates with a cinematic camera and drifting dust. After an encounter, the opposing banner lowers and the saffron banner rises. All three forts remain on the shared map throughout the campaign.

## Play

Open `index.html` in a modern browser. No installation, server or engine is required.

- Move with WASD or arrow keys.
- Use the collapsible **Campaign map** to see your position, all three forts, camps and your next objective. Select **Expand map** for a larger view.
- Each chapter starts at a different side of the expanded map, with its own camp, paths and landscape.
- Follow the gold marker and press E or Space nearby to interact.
- Speak to the chapter character at base camp, then harvest all three fields.
- Return to camp to plan and begin the cinematic walk toward the fort. The animated encounter follows.
- Encounters last at least 24 seconds and take place on open ground outside each fort.
- Harvesting increases Mavala power. During an encounter, press **R** or select **Rally** to restore six power points, up to 100, with a four-second cooldown.
- Hear the outcome, train at the pavilion, buy supplies and rest in the fort.
- Return to the gate to begin the journey to the next camp. Previously secured forts remain in the world.
- Training adds 10 power, rest adds 5, and each accessory adds 2, up to 100. Power and purchases carry into later chapters. An encounter awards 30 shop coins.
- Each field earns 10 points and regrows two minutes after harvesting. Fields have independent real-time timers and can be harvested again while the chapter remains open.
- Encounter completion earns 100 points. Harvest points bank when the encounter finishes, and subsequent harvests bank immediately. The campaign awards at least 390 points.
- Touch controls appear on touch devices.
- On mobile, use the on-screen arrows to move and **Interact** to speak, harvest or continue. Tap **Campaign map** to open it.
- Restart resets the campaign.

## Project files

- `index.html` — game page and interface
- `style.css` — interface styling
- `src/scene.js` — Three.js scene, movement and story progression
- `src/audio.mjs` — procedural audio and interaction cues
- `dist/game.js` — bundled game, ready to open offline
- `Swarajya-Story.md` — expanded narrative and historical references

## Development

Install Node.js, then run `npm install` and `npm run build` after changing the source. Open `index.html` to play. `npm run dev` watches the source for changes.

For a rendering check on Windows, run `node tests/render.cjs` with Edge installed. Set `BROWSER_PATH` to use another Chromium executable and `SCREENSHOT_PATH` to choose the screenshot location.

The campaign visits Torna and Rajgad in the 1640s, then jumps to the 1670 return to Kondana, now known as Sinhagad. The earlier forts were associated with the Adilshahi kingdom. Kondana passed to the Mughals in 1665 and was retaken in 1670 under Tanaji Malusare. See the [Maharashtra State Gazetteer](https://gazetteers.maharashtra.gov.in/cultural.maharashtra.gov.in/english/gazetteer/History%20Part/History_II/chapter_9.pdf) and [Maharashtra Tourism](https://maharashtratourism.gov.in/fort/sinhagad/).

Dialogue, harvest tasks and encounters are fictional game abstractions. In particular, Rajgad's establishment was a construction project, and the staged encounters at Torna and Rajgad do not reconstruct historical battles. The forts share a procedural layout with chapter-specific structures. The game does not use Unreal Engine. The optional Claude Code plugin configuration in `.claude/settings.json` is for future Unreal development and is not needed to play.
