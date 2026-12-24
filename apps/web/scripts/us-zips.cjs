/**
 * Makes apps/web/data/us-zips.json: the city of every US ZIP code, by state, as "city,75201-75212 75214;…" (see readZip in
 * src/near.ts). The cities are named as in us-cities.json, so run it after us-cities.cjs, and only to refresh it:
 *   npm pack zipcodes@8.0.0   (and unpack it)
 *   node apps/web/scripts/us-zips.cjs <zipcodes dir>
 */
const { readFileSync, writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');

(async () => {
  const { cityKey, readCities, spotOf } = await import('../src/near.ts');
  const spots = readCities(JSON.parse(readFileSync(join(__dirname, '../data/us-cities.json'), 'utf8')));
  const all = Object.values(require(join(resolve(process.argv[2]), 'lib/codes.js')).codes)
    .filter((z) => /^\d{5}$/.test(z.zip) && spotOf(spots, `${z.city}, ${z.state}`))
    .sort((a, b) => (a.zip < b.zip ? -1 : 1));
  /** state → city → runs of codes with no other code between them */
  const out = {};
  let last = null;
  for (const z of all) {
    const city = cityKey(z.city);
    const runs = ((out[z.state] ??= {})[city] ??= []);
    if (last === runs) runs.at(-1)[1] = z.zip;
    else runs.push([z.zip, z.zip]);
    last = runs;
  }
  const lines = Object.keys(out).sort().map((s) => [s, Object.entries(out[s]).map(([c, runs]) => `${c},${runs.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(' ')}`).join(';')]);
  writeFileSync(join(__dirname, '../data/us-zips.json'), `${JSON.stringify(Object.fromEntries(lines), null, 1)}\n`);
  console.log(`${all.length} ZIP codes`);
})();
