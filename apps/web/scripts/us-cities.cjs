/**
 * Makes apps/web/data/us-cities.json, where every US city is (see src/near.ts). Run again only to refresh it:
 *   npm pack all-the-cities@3.1.0 zipcodes@8.0.0   (unpack both, and `npm i pbf@3` inside all-the-cities)
 *   node apps/web/scripts/us-cities.cjs <all-the-cities dir> <zipcodes dir>
 * Cities and towns come from GeoNames (CC BY 4.0, credited on the About page); neighborhoods and small places it
 * doesn't list ("Playa Vista") come from US ZIP codes, at the middle of their codes.
 */
const { writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');

const [geonames, zips] = process.argv.slice(2).map((d) => resolve(d));
const STATES = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
const middle = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];

(async () => {
  const { cityKey } = await import('../src/near.ts');
  const found = new Map();
  for (const c of require(geonames)) {
    if (c.country !== 'US' || !STATES.has(c.adminCode)) continue;
    const key = `${c.adminCode}|${cityKey(c.name)}`;
    if (!(found.get(key)?.people >= c.population)) found.set(key, { people: c.population, lat: c.loc.coordinates[1], lon: c.loc.coordinates[0] });
  }
  // GeoNames writes "New York City"; everyone else writes "New York".
  found.set('NY|new york', found.get('NY|new york city'));
  const byZip = new Map();
  for (const z of Object.values(require(join(zips, 'lib/codes.js')).codes)) {
    // The ZIP list writes "N Little Rock" and "S Coffeyville".
    const key = `${z.state}|${cityKey(z.city).replace(/^n /, 'north ').replace(/^s /, 'south ')}`;
    if (!STATES.has(z.state) || !z.latitude || found.has(key)) continue;
    byZip.set(key, [...(byZip.get(key) ?? []), z]);
  }
  for (const [key, list] of byZip) found.set(key, { lat: middle(list.map((z) => z.latitude)), lon: middle(list.map((z) => z.longitude)) });
  // Townships, bases, neighborhoods and counties people name as a job's town, at the town beside them (data/more-places.json).
  for (const [state, places] of Object.entries(require('../data/more-places.json'))) {
    for (const [name, beside] of places.split(';').map((p) => p.split('='))) if (!found.has(`${state}|${name}`)) found.set(`${state}|${name}`, found.get(`${state}|${beside}`));
  }
  const out = {};
  for (const [key, c] of [...found].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const [state, name] = key.split('|');
    if (name) (out[state] ??= []).push(`${name},${Math.round(c.lat * 100)},${Math.round(c.lon * 100)}`);
  }
  writeFileSync(join(__dirname, '../data/us-cities.json'), `${JSON.stringify(Object.fromEntries(Object.entries(out).map(([s, l]) => [s, l.join(';')])), null, 1)}\n`);
  console.log(`${found.size} places`);
})();
