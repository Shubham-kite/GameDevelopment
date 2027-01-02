# Swarajya — The First Three Forts

Play online at [Swarajya on GitHub Pages](https://shubham-kite.github.io/GameDevelopment/),
or download the game from the [latest release](https://github.com/Shubham-kite/GameDevelopment/releases/latest)
and open `index.html` — no installation needed.

A lightweight browser story game inspired by Chhatrapati Shivaji Maharaj's early fort
acquisitions. Explore a stylized 3D Sahyadri landscape across **Torna**, **Rajgad** and
**Kondana (Sinhagad)**: defend threatened villages, muster your Mavalas at camp, march
with them to the fort, and fight in the encounter at the gate.

![Chapter 1 title card at Torna base camp](docs/screenshots/01-title-card.png)

## Quickstart — playing in 30 seconds

1. Open `index.html` in any modern browser (or use the GitHub Pages link above).
2. Tap the **gear icon** (top-right) and choose **Sound on** — browsers only allow
   audio after you interact, and the score is worth hearing.
3. Move with **WASD / arrow keys** (or the on-screen arrows on touch devices).
4. Follow the **gold marker** and objective text (top-right). Press **E** (or **Space**,
   or tap **Interact**) near anything glowing to talk, fight, harvest, or continue.

That's it — the game guides you from there. Everything else below is a reference.

## Screenshots

| | |
|---|---|
| ![Base camp overview](docs/screenshots/02-camp-overview.png) | ![Village under attack — raid panel, smoke and beacon](docs/screenshots/03-village-raid.png) |
| **Base camp** — tents, council table, alarm dhol and fields around you | **Village raid** — smoke over the rooftops, red beacon, countdown to impact |
| ![Camp hub: war drum rally timing game](docs/screenshots/04-camp-hub-dhol.png) | ![Rajgad foundation task](docs/screenshots/05-rajgad-foundation.png) |
| **Camp activity hub** — beat the dhol on the ring to rally the warband | **Raise the foundation** — hammer stones into place at Rajgad's camp |
| ![Fort battle at the gate](docs/screenshots/06-fort-battle.png) | ![Mobile battle with touch controls](docs/screenshots/07-mobile-battle.png) |
| **Fort battle** — fight the enemy line yourself; Rally builds Mavala power | **On mobile** — D-pad + Interact stay available mid-battle |

## Controls

| Action | Keyboard / mouse | Touch |
|---|---|---|
| Move | WASD or arrow keys | On-screen arrows |
| Interact / talk / continue dialogue | **E** or **Space** | **Interact** button |
| Fight (raid & fort battle) | **E**, **J**, or click the scene | **Interact** button or tap the scene |
| Rally (during fort battle) | **R** or the Rally button | Tap **Rally** |
| Campaign map | Panel bottom-right, **Expand map** | Same panel |
| Settings (sound, view fort, restart) | Gear icon top-right | Gear icon top-right |

## How to play — the campaign loop

Each of the three chapters (Torna 1646 → Rajgad 1647 → Sinhagad/Kondana 1670) follows
the same story rhythm, with a **different required task** at camp each time:

1. **Speak at base camp.** Walk to the gold marker and press E to hear the chapter briefing.
2. **Defend the village.** Raiders attack the nearby hamlet — smoke rises over the
   rooftops and a red beacon marks the village. Either beat the **alarm dhol** at camp
   twice to rally the Mavalas (they run in and fight alongside you for ~12 seconds), or
   run out and **fight the raiders face-to-face**: strike them with E/J/click, knock them
   back, stagger them, drive them off. If they reach the homes, stores are lost (−score).
3. **Complete the chapter task at the camp activity hub** (council table), then choose
   **Begin the walk**. The other two hub activities are optional bonuses.
4. **March & battle.** The Mavalas walk with you to the fort. At the gate, the encounter
   begins: **you fight personally** — run up to enemy soldiers and strike them
   (E/J/click). Each hit earns power and score; kills earn more. Press **Rally (R)**
   when power is available to restore resolve.
5. **After victory** the enemy banner falls and the saffron banner rises. Visit the
   outcome marker, then prepare: **train** at the pavilion (+10 power), buy supplies at
   the shop (battle spoils give coins; each accessory +2 power), and **rest** in the
   quarters (+5 power).
6. **Travel on.** Return to the fort gate to depart for the next camp. Secured forts stay
   on the shared landscape and map. Finish all three forts to complete the campaign.

### Chapter tasks

| Chapter | Required camp task | What you do |
|---|---|---|
| **1 · Torna (1646)** | War drum rally | Strike the dhol exactly as the golden cursor crosses each beat ring |
| **2 · Rajgad (1647)** | Raise the foundation | Hammer 8 foundation stones into place (they appear at camp) |
| **3 · Sinhagad (1670)** | Scout the pass | Slip past the sweeping patrol when its back is turned, 3 crossings |

Optional hub drills rotate too: archery practice (timing), reading enemy patrol reports
to pick the safe route, and the other chapters' tasks. Completing all three activities
in a chapter gives a bonus before the march.

**Village life:** the settlements are alive — farmers hoe the fields and carry harvest
bundles back to camp, villagers roam between village, camp and fields, travellers walk
the camp-to-fort road, sentries pace the fort gate, villagers chat in the hamlet and
gather at the fort market and village well, a priest bows at the shrine, a dog trots
alongside your hero, another dog patrols the
hamlet, and a cow grazes by the village.

### Mavala Power & Swarajya Score

- **Mavala Power (0–100)** starts at 60 and carries across chapters. Harvesting, drills,
  raids, training, rest, shop purchases and battle hits raise it; a lost village lowers it.
  Full power fuels **Rally** during battles.
- **Score** banks when each encounter finishes (plus a campaign bonus pool from
  activities, raids and harvested fields). Fields are worth 10 points and regrow two minutes
  after harvesting, so optional harvesting is a relaxed way to top up your score.
- The **Campaign map** (bottom-right) shows all three forts, camps, routes and your
  objective. Expand it for a larger view — ownership flags turn saffron when secured.

### Settings, sound & music

- Gear menu: **Sound on/off**, **View fort** (slow aerial orbit — move to return),
  **Restart game**.
- The score is **100% original and synthesized live** in Web Audio (`src/music.mjs`):
  Bhupali melody on bansuri-like flute, harmonium-style chords, Lavani keherwa dhol
  rhythm, Powada-style chant on journeys, shehnai-style leads and tasha rolls in battle,
  tutari fanfares and “Har Har Mahadev” / “Jai Bhavani” cries for victory moments.
  Ambient wind, birds and footsteps adapt to what you're doing. No audio files, so the
  game works offline from a single folder.

## Tips for first-time players

- **Sound the drum early.** The raid countdown is generous (22–26s), but the Mavala
  response takes a few seconds to arrive — fighting alongside them is the fun part.
- **Your hero fights.** In raids and fort battles, get close and strike repeatedly;
  raiders/soldiers stagger and knock back, so keep swinging.
- **Rally at full power.** Rally is strongest when Mavala Power is high — hits in battle
  build it fast.
- **Lost?** Follow the gold beacon and the objective line (top-right); the map's gold
  dot mirrors it.

## Development

Requirements: Node.js. The built game (`dist/game.js`) is committed, so opening
`index.html` works with no build step. After changing source:

```bash
npm install
npm run build     # embeds optional model data + bundles src/scene.js -> dist/game.js
npm run dev       # watch mode (unminified) while developing
```

Checks:

```bash
node --test tests/camera.test.mjs tests/fields.test.mjs   # camera collision + field timers
node tests/render.cjs                                     # headless render smoke test (needs Edge/Chrome;
                                                        # set BROWSER_PATH / SCREENSHOT_PATH to override)
```

### Project files

| Path | What it is |
|---|---|
| `index.html` / `style.css` | Page, HUD, panels and responsive/touch styling |
| `src/scene.js` | Three.js world, villages, characters, combat, campaign flow |
| `src/music.mjs` | Procedural Maratha score (instruments synthesized into buffers) |
| `src/audio.mjs` | Soundscape: mastering chain, ambience, interaction sounds |
| `src/map.mjs`, `src/camera.mjs`, `src/fields.mjs` | Campaign map drawing, camera collision, field regrowth timers |
| `dist/game.js` | Bundled game — just open `index.html` |
| `docs/screenshots/` | Screenshots used in this README |
| `Swarajya-Story.md` | Expanded narrative and historical references |
| `assets/README.txt` | Optional drop-in Mavala model instructions |

Rendering notes: instanced grass/trees/units, merged static batches, a 512–1024px shadow
map by device class, **dynamic resolution scaling** that trades pixel density to hold
frame rate on weaker hardware, and a low cinematic follow camera with a warm grade and
vignette (inspired by modern scenic drivers like Strada) plus a live distance-to-objective
readout in the HUD. Surfaces use procedural canvas detail textures (terrain grain, stone
grain, animated water) and image-based lighting from a generated sky gradient — no external
HDR/texture downloads, so the game stays a single static folder for GitHub Pages and offline play.

## History note & credits

The campaign visits Torna and Rajgad in the 1640s, then jumps to the 1670 return to
Kondana, now known as Sinhagad. The earlier forts were associated with the Adilshahi
kingdom; Kondana passed to the Mughals in 1665 and was retaken in 1670 under Tanaji
Malusare. See the [Maharashtra State Gazetteer](https://gazetteers.maharashtra.gov.in/cultural.maharashtra.gov.in/english/gazetteer/History_II/chapter_9.pdf)
and [Maharashtra Tourism](https://maharashtratourism.gov.in/fort/sinhagad/).

Forts and villages are stylized interpretations, and dialogue, tasks and encounters are
fictional game abstractions — Rajgad's establishment was a construction project, and the
staged encounters do not reconstruct historical battles. The optional `assets/mavala.glb`
drop-in (see `assets/README.txt`) can use the CC BY 4.0 model by **37omkar**; the shipped
game uses original procedural characters by default. Built with [Three.js](https://threejs.org/).
