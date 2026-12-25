# Swarajya — The First Three Forts

A lightweight browser story game inspired by Chhatrapati Shivaji Maharaj's early fort acquisitions. Explore a stylized 3D Sahyadri landscape across Torna, Rajgad and Kondana.

The Three.js scene includes a cinematic opening camera, animated grass and banners, drifting clouds, moving characters, shadows and atmospheric mountain layers. The art is procedural and serves as a prototype for the more detailed storybook style of [Lusion's My Little Storybook](https://exp-my-little-storybook.lusion.co/).

## Play

Open `index.html` in a modern browser. No installation, server or engine is required.

- Move with WASD or arrow keys.
- Follow the gold marker and press E or Space nearby to interact.
- Continue through dialogue to advance the campaign.
- Touch controls appear on touch devices.
- Restart resets the campaign.

## Project files

- `index.html` — game page and interface
- `style.css` — interface styling
- `src/scene.js` — Three.js scene, movement and story progression
- `dist/game.js` — bundled game, ready to open offline
- `Swarajya-Story.md` — expanded narrative and historical references

## Development

Install Node.js, then run `npm install` and `npm run build` after changing the source. Open `index.html` to play. `npm run dev` watches the source for changes.

For a rendering check on Windows, run `node tests/render.cjs` with Edge installed. Set `BROWSER_PATH` to use another Chromium executable and `SCREENSHOT_PATH` to choose the screenshot location.

The game is a stylized prototype. Dialogue and encounters are fictional, and the order of early fort acquisitions is disputed. The forts share a procedural layout with chapter-specific structures. The game does not use Unreal Engine. The optional Claude Code plugin configuration in `.claude/settings.json` is for future Unreal development and is not needed to play.
