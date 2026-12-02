// Downloads fresh card data for every app ("npm run data"), one app at a time.
//
// One source being down (a website outage, an expired certificate, a TCGplayer change caught by an app's
// own checks) shouldn't stop every other game from updating. When an app's data script fails, that app
// keeps the card data that's live on the site now, and the rest carry on. The failed apps are listed at
// the end and, on GitHub Actions, in the "failed" step output: the deploy workflow publishes the site,
// then fails the run so GitHub sends its usual failure email.

import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SITE = 'https://milkneggs.github.io/tcg-deckbuilder';
const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
// "npm run data -- pokemon fab" updates only those apps.
const only = process.argv.slice(2);
const apps = readdirSync(join(root, 'apps')).filter((a) => {
  const pkg = join(root, 'apps', a, 'package.json');
  return (!only.length || only.includes(a)) && existsSync(pkg) && JSON.parse(readFileSync(pkg, 'utf8')).scripts?.data;
});

const failed = [];
const missing = [];
for (const app of apps) {
  console.log(`\n=== ${app}`);
  // One command string: npm is npm.cmd on Windows, which needs a shell. App names are folder names.
  const run = spawnSync(`npm run data -w apps/${app}`, { cwd: root, stdio: 'inherit', shell: true });
  if (run.status === 0) continue;
  failed.push(app);
  console.log(`!!! ${app}: data script failed; keeping the card data that's live on the site`);
  try {
    const res = await fetch(`${SITE}/${app}/data/cards.json`);
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const text = await res.text();
    const cards = JSON.parse(text).cards;
    if (!Array.isArray(cards) || !cards.length) throw new Error('no cards in it');
    const dir = join(root, 'apps', app, 'public', 'data');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'cards.json'), text);
    console.log(`    kept ${cards.length} live cards (updated ${JSON.parse(text).updated ?? 'unknown'})`);
  } catch (err) {
    // Locally an earlier download may still be there; on GitHub there's nothing to build with.
    const local = join(root, 'apps', app, 'public', 'data', 'cards.json');
    if (existsSync(local)) console.log(`    couldn't get the live cards (${err.message}); keeping the copy already here`);
    else {
      console.log(`    couldn't get the live cards either: ${err.message}`);
      missing.push(app);
    }
  }
}

console.log(failed.length ? `\nData failed for: ${failed.join(', ')} (they keep the live cards)` : '\nAll card data updated');
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `failed=${failed.join(' ')}\n`);
if (process.env.GITHUB_STEP_SUMMARY && failed.length)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Card data failed for: ${failed.join(', ')}\nThey kept the cards that were live; see the "npm run data" log.\n`);
// Without any card data an app can't be built, so stop the deploy.
if (missing.length) {
  console.error(`No card data at all for: ${missing.join(', ')}`);
  process.exit(1);
}
