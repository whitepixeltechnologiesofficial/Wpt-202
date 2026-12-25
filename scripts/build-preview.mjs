#!/usr/bin/env node
/**
 * Builds the playable web preview into dist-preview/. Unlike a normal web export it uses only
 * relative addresses, so the folder works from any address, not only from the top of a website.
 * Usage: npm run build:preview
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const out = 'dist-preview';
const appName = fs.readFileSync('config/app.ts', 'utf8').match(/appName: "([^"]+)"/)[1];
fs.rmSync(out, { recursive: true, force: true });
execFileSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', out], { stdio: 'inherit' });

const short = (name) => name.replace(/\.[0-9a-f]{32}\./, '.');
const files = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? files(full) : [full];
  });

// Short, plain names in two folders: js/ for code, files/ for fonts, sounds and pictures.
const names = new Map(); // old address inside the code -> new address
const used = new Set();
fs.mkdirSync(path.join(out, 'js'));
fs.mkdirSync(path.join(out, 'files'));
for (const file of files(out)) {
  const address = path.relative(out, file).split(path.sep).join('/');
  if (address.startsWith('_expo/')) {
    const base = path.basename(file, '.js').replace(/-[0-9a-f]{32}$/, '').replace(/[^\w-]/g, '').replace(/^_+/, '');
    let name = base;
    for (let n = 2; used.has(name); n += 1) name = `${base}-${n}`;
    used.add(name);
    names.set(`/${address}`, `js/${name}.js`);
    fs.renameSync(file, path.join(out, 'js', `${name}.js`));
  } else if (address.startsWith('assets/')) {
    if (address.includes('expo-router')) continue; // only its own error page uses these
    fs.renameSync(file, path.join(out, 'files', short(path.basename(file))));
  }
}
for (const extra of ['_expo', 'assets', 'metadata.json', 'favicon.ico']) fs.rmSync(path.join(out, extra), { recursive: true, force: true });

for (const file of files(path.join(out, 'js'))) {
  let text = fs.readFileSync(file, 'utf8');
  for (const [from, to] of names) text = text.split(`"${from}"`).join(`globalThis.__previewBase+"${to}"`);
  text = text.replace(/"\/assets\/[^"]*\/([^"/]+)"/g, (_, name) => `globalThis.__previewBase+"files/${short(name)}"`);
  fs.writeFileSync(file, text);
}

const page = path.join(out, 'index.html');
let html = fs.readFileSync(page, 'utf8');
const sources = [...html.matchAll(/<script src="([^"]+)" defer><\/script>/g)].map((match) => names.get(match[1]));
html = html
  .replace(/<script src="[^"]+" defer><\/script>/g, '')
  .replace(/<link rel="icon"[^>]*>/, '')
  .replace(/<title>[^<]*/, `<title>${appName}`)
  .replace('</body>', `<script>
      // The address has changed by now, so the full addresses are used.
      for (const name of ${JSON.stringify(sources)}) {
        const script = document.createElement('script');
        script.src = globalThis.__previewBase + name;
        script.async = false;
        document.body.append(script);
      }
    </script>
  </body>`)
  .replace('<title>', `<meta name="claude:search" content="A playable preview of WPT 202 - A, a phone-down app. Focus by day grows flowers, phone-free nights collect stars, and an alarm ends with a small mission. Use the fast-forward button to jump ahead in time.">
    <script>
      // Remember where the preview lives, then let the app start at its own first screen.
      globalThis.__previewUrl = location.href.split('#')[0];
      globalThis.__previewBase = new URL('.', location.href).href;
      if (location.pathname !== '/') try { history.replaceState(null, '', '/'); } catch (e) { /* stays here */ }
    </script>
    <title>`);
fs.writeFileSync(page, html);
console.log(`Built ${out}`);
