// Embeds assets/mavala.glb into assets/mavala-data.js so the game can load
// the CC BY Mavala model even when index.html is opened directly from disk.
const fs = require('node:fs');
const path = require('node:path');
const src = path.join(__dirname, '..', 'assets', 'mavala.glb');
const out = path.join(__dirname, '..', 'assets', 'mavala-data.js');
if (!fs.existsSync(src)) {
  fs.writeFileSync(out, '// Place the CC BY Mavala GLB at assets/mavala.glb and run npm run embed-model\nwindow.MAVALA_MODEL_BASE64="";\n');
  console.log('No assets/mavala.glb found; wrote empty placeholder.');
} else {
  const b64 = fs.readFileSync(src).toString('base64');
  fs.writeFileSync(out, 'window.MAVALA_MODEL_BASE64="' + b64 + '";\n');
  console.log('Embedded mavala.glb (' + Math.round(b64.length / 1024) + ' KB) into assets/mavala-data.js');
}
