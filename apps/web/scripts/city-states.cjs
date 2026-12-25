/**
 * Makes apps/web/data/city-states.json: which state a city is in when a posting leaves the state out (see
 * src/place.ts). Run again only to refresh it:
 *   npm i --ignore-scripts all-the-cities@3.1.0 us-atlas@3.0.1   (in an empty folder)
 *   node apps/web/scripts/city-states.cjs <that folder>/node_modules
 * Cities come from GeoNames (CC BY 4.0, credited on the About page), counties from the US Census Bureau.
 */
const { writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');

const modules = resolve(process.argv[2]);
const FIPS = { '01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', 10: 'DE', 11: 'DC', 12: 'FL', 13: 'GA', 15: 'HI', 16: 'ID', 17: 'IL', 18: 'IN', 19: 'IA', 20: 'KS', 21: 'KY', 22: 'LA', 23: 'ME', 24: 'MD', 25: 'MA', 26: 'MI', 27: 'MN', 28: 'MS', 29: 'MO', 30: 'MT', 31: 'NE', 32: 'NV', 33: 'NH', 34: 'NJ', 35: 'NM', 36: 'NY', 37: 'NC', 38: 'ND', 39: 'OH', 40: 'OK', 41: 'OR', 42: 'PA', 44: 'RI', 45: 'SC', 46: 'SD', 47: 'TN', 48: 'TX', 49: 'UT', 50: 'VT', 51: 'VA', 53: 'WA', 54: 'WV', 55: 'WI', 56: 'WY' };
const STATES = new Set(Object.values(FIPS));
/** In the US, though in no state. */
const ISLANDS = new Set(['PR', 'GU', 'VI', 'MP', 'AS']);
/** A name alone stands for one place when that place has this many times the people of the next one. */
const VERY_CLEAR = 10;
const CLEARLY_ABROAD = 6;
/** A place with at least this part of the people of the largest US one is a likely meaning of the name. */
const LIKELY = 0.2;

(async () => {
  const { cityKey } = await import('../src/near.ts');
  const names = new Map();
  for (const c of require(join(modules, 'all-the-cities'))) {
    const us = c.country === 'US' && STATES.has(c.adminCode);
    const n = names.get(cityKey(c.name)) ?? { us: new Map(), abroad: 0 };
    if (us) n.us.set(c.adminCode, Math.max(n.us.get(c.adminCode) ?? 0, c.population));
    else if (!ISLANDS.has(c.country)) n.abroad = Math.max(n.abroad, c.population);
    names.set(cityKey(c.name), n);
  }
  // GeoNames has it as "Genève".
  names.get('geneva').abroad = 201_818;
  const likely = {};
  const anywhere = {};
  const abroad = [];
  for (const [name, n] of [...names].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (name.length < 3) continue;
    const [first, second] = [...n.us].sort((a, b) => b[1] - a[1]);
    const people = first?.[1] ?? 0;
    if (people >= 1000) for (const [state, p] of n.us) if (p > LIKELY * people) (likely[state] ??= []).push(name);
    if (people >= 50_000 && people >= VERY_CLEAR * Math.max(n.abroad, second?.[1] ?? 0)) (anywhere[first[0]] ??= []).push(name);
    if (n.abroad >= 50_000 && n.abroad >= CLEARLY_ABROAD * people) abroad.push(name);
  }
  const atlas = require(join(modules, 'us-atlas/counties-10m.json'));
  const { scale, translate } = atlas.transform;
  /** The middle of a county's outline, in degrees × 100 like the cities. */
  const middle = (c) => {
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const i of c.arcs.flat(Infinity)) {
      let [x, y] = [0, 0];
      for (const [dx, dy] of atlas.arcs[i < 0 ? ~i : i]) {
        x += dx;
        y += dy;
        box.splice(0, 4, Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y));
      }
    }
    const at = (axis) => Math.round((((box[axis] + box[axis + 2]) / 2) * scale[axis] + translate[axis]) * 100);
    return `${at(1)},${at(0)}`;
  };
  const counties = {};
  for (const c of atlas.objects.counties.geometries) {
    const state = FIPS[c.id.slice(0, 2)];
    // Virginia's independent cities are listed as counties too ("Suffolk").
    if (state && !(state === 'VA' && c.id >= '51500')) (counties[state] ??= new Set()).add(`${cityKey(c.properties.name)},${middle(c)}`);
  }
  const lists = (o) => Object.fromEntries(Object.entries(o).sort().map(([s, l]) => [s, [...l].sort().join(';')]));
  writeFileSync(join(__dirname, '../data/city-states.json'), `${JSON.stringify({ likely: lists(likely), anywhere: lists(anywhere), counties: lists(counties), abroad: abroad.join(';') }, null, 1)}\n`);
})();
