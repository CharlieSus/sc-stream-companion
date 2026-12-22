// Builds the browser demo in docs/demo (served by GitHub Pages): node tools/build-demo.js
// Run it again after changing anything in web/ or src/, so the demo keeps up with the app.
//
// The demo is the app's own pages and its own code for turning game data into widget values, put together
// so they run in a web page with a made-up game (src/sim-game.js) in place of the app on your PC:
//   app.js      the app code the demo needs, from src/
//   host.js     the stand-in for the app (tools/demo/host.js)
//   shim.js     points the app's pages at that stand-in (tools/demo/shim.js)
//   index.html  the demo page itself (tools/demo/index.html)
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'demo');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8').replace(/\r\n/g, '\n');
const write = (name, text) => fs.writeFileSync(path.join(OUT, name), text);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// The app code, each file wrapped so its require() finds the others.
const MODULES = ['fields', 'state', 'config', 'sim-game'];
write('app.js', '// Made by tools/build-demo.js from src/. Do not edit: change the files in src/ and build again.\n(function () {\n'
  + 'const made = {}, files = {};\n'
  + 'function require(name) { const k = name.replace(\'./\', \'\'); if (!made[k]) { const module = { exports: {} }; made[k] = module; files[k](module, module.exports, require); } return made[k].exports; }\n'
  + MODULES.map((m) => `files['${m}'] = function (module, exports, require) {\n${read('src', m + '.js')}\n};\n`).join('')
  + 'window.SCAPP = { fields: require(\'./fields\'), state: require(\'./state\'), config: require(\'./config\'), sim: require(\'./sim-game\') };\n})();\n');

for (const f of ['overlay.css', 'overlay.js']) write(f, read('web', f));
for (const f of ['host.js', 'shim.js', 'index.html']) write(f, read('tools', 'demo', f));
// The app's pages, with the shim in front of their own script. The setup page becomes setup.html.
for (const [from, to] of [['overlay.html', 'overlay.html'], ['canvas.html', 'canvas.html'], ['index.html', 'setup.html']]) {
  const html = read('web', from);
  const at = html.lastIndexOf('<script');
  write(to, html.slice(0, at) + '<script src="shim.js"></script>\n' + html.slice(at));
}
console.log('Built docs/demo: ' + fs.readdirSync(OUT).join(', '));
