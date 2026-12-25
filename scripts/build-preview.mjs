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

const files = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? files(full) : [full];
  });

// Brackets in a file name are not allowed everywhere.
const scripts = path.join(out, '_expo/static/js/web');
const renamed = [];
for (const name of fs.readdirSync(scripts)) {
  const plain = name.replace(/[[\]]/g, '');
  if (plain === name) continue;
  fs.renameSync(path.join(scripts, name), path.join(scripts, plain));
  renamed.push([name, plain]);
}

for (const file of files(out).filter((name) => name.endsWith('.js'))) {
  let text = fs.readFileSync(file, 'utf8');
  for (const [from, to] of renamed) text = text.split(from).join(to);
  text = text.replace(/"\/(assets|_expo)\//g, 'globalThis.__previewBase+"$1/');
  fs.writeFileSync(file, text);
}

const page = path.join(out, 'index.html');
let html = fs.readFileSync(page, 'utf8');
const sources = [...html.matchAll(/<script src="\/([^"]+)" defer><\/script>/g)].map((match) => match[1]);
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
