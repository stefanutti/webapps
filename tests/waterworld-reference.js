// Run the actual HTML algorithm without its UI, with supplied random draws.
const fs = require('node:fs');
const path = require('node:path');
const { draws, target } = JSON.parse(fs.readFileSync(0, 'utf8'));
const html = fs.readFileSync(path.join(__dirname, '..', 'waterworld-colonization-v-1.html'), 'utf8');
const algorithm = html.slice(html.indexOf('const DELTA ='), html.indexOf('/* ---------- v15:'))
  .replace("addEventListener('resize', resize); resize();", '')
  .replace('if(maxR>=RMAX)', 'if(false)'); // Display cap does not apply to batch generation.
const exporter = html.slice(html.indexOf('function exportVerticesFile()'), html.indexOf('/* ---------- loop, controls, stats ----------'));
const run = new Function('draws', 'target', `${algorithm}
  const btnRun = {classList: {remove() {}}}, btnClose = {};
  const closeToast = {classList: {add() {}, remove() {}}};
  function setRunIcon() {} function resetLog() {} function syncControls() {}
  function hideFullToast() {}
  let draw = 0, saved;
  Math.random = () => {
    if (draw >= draws.length) throw new Error('Random tape exhausted');
    return draws[draw++];
  };
  const Blob = function(parts) { saved = parts[0]; };
  const URL = {createObjectURL() {}, revokeObjectURL() {}};
  const document = {createElement() { return {click() {}}; }};
  ${exporter}
  reset();
  while (faces.length + 1 < Math.max(3, target)) attemptMove();
  exportVerticesFile();
  const before = JSON.parse(saved);
  let steps = 0;
  while (!tryPromotionMove(true)) {
    if (++steps > 10000) throw new Error('Closure did not terminate');
  }
  exportVerticesFile();
  return {before, after: JSON.parse(saved)};
`);
process.stdout.write(JSON.stringify(run(draws, target)));
