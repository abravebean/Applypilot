// Bundles the desktop app into plain JavaScript for Electron: out/main.mjs + out/public/.
// Node's TypeScript support doesn't run inside node_modules (where the core package sits once
// packaged), so the app ships as one bundle. Playwright stays outside the bundle: it is loaded
// from node_modules and drives the person's installed Google Chrome.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'out');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
  entryPoints: [join(here, 'main.ts')],
  outfile: join(out, 'main.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  sourcemap: true,
  external: ['electron', 'playwright', 'playwright-core'],
  // Some bundled CommonJS packages call require(); give the ESM bundle one.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'warning',
});
// The page's files, next to the bundle (the server serves them from ./public).
cpSync(join(here, '..', 'src', 'dashboard', 'public'), join(out, 'public'), { recursive: true });
console.log('Built out/main.mjs');
