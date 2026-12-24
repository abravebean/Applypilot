// Builds the unpacked extension into dist/: load it at chrome://extensions with "Load unpacked".
//
//   node build.mjs           production build
//   node build.mjs --watch   development: rebuilds on every change, and the loaded extension
//                            reloads itself (no clicking reload on chrome://extensions)
import { context } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, watch, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'dist');
const dev = process.argv.includes('--watch');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const entries = { background: 'src/background.ts', app: 'src/app/app.ts', popup: 'src/popup/popup.ts' };
// The form filler's content scripts (src/content/*.ts) are classic scripts, so they build separately as IIFE.
const contentDir = join(here, 'src', 'content');
const content = existsSync(contentDir)
  ? Object.fromEntries(readdirSync(contentDir).filter((f) => /^[a-z-]+\.ts$/.test(f)).map((f) => [`content/${f.replace(/\.ts$/, '')}`, join(contentDir, f)]))
  : {};

/** Each finished build writes a new id; the dev build of the extension watches it and reloads itself. */
const stamp = () => {
  if (dev) writeFileSync(join(out, 'build-id.json'), JSON.stringify({ id: Date.now() }));
};
const copyStatic = () => {
  cpSync(join(here, 'static'), out, { recursive: true });
  // The spelling check's word list, with its license.
  mkdirSync(join(out, 'spell'), { recursive: true });
  const dictionary = dirname(fileURLToPath(import.meta.resolve('dictionary-en')));
  for (const [from, to] of [['index.aff', 'en.aff'], ['index.dic', 'en.dic'], ['license', 'LICENSE.txt']]) cpSync(join(dictionary, from), join(out, 'spell', to));
  stamp();
};
const reportAndStamp = {
  name: 'stamp',
  setup(b) {
    b.onEnd((r) => {
      if (r.errors.length) return console.error(`Build failed (${r.errors.length} errors); the extension keeps the last good build.`);
      stamp();
      if (dev) console.log(`Rebuilt ${new Date().toLocaleTimeString()}`);
    });
  },
};
const common = {
  outdir: out,
  bundle: true,
  platform: 'browser',
  target: 'chrome120',
  sourcemap: true,
  legalComments: 'none',
  logLevel: 'warning',
  define: { __DEV__: String(dev) },
  plugins: [reportAndStamp],
};
const contexts = [await context({ ...common, entryPoints: Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, join(here, v)])), format: 'esm' })];
if (Object.keys(content).length) contexts.push(await context({ ...common, entryPoints: content, format: 'iife' }));

copyStatic();
if (dev) {
  for (const c of contexts) await c.watch();
  watch(join(here, 'static'), { recursive: true }, () => copyStatic());
  console.log(`Watching. Load ${out} once with "Load unpacked"; after that it updates itself on every change.`);
} else {
  for (const c of contexts) {
    await c.rebuild();
    await c.dispose();
  }
  console.log(`Built ${Object.keys(entries).length + Object.keys(content).length} scripts into dist/`);
}
