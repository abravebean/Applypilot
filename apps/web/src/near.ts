/**
 * "Within 25 miles of Plano, TX": where US cities are, so jobs in the towns around one can be found. The whole list
 * (data/cities.json, the same file for everyone) is read by the page and the distance worked out there, so the city
 * someone picks is sent nowhere. Straight-line miles.
 */

/** A state's cities as "name,lat,lon;…", degrees × 100 (about half a mile), by state code. */
export type CityFile = Record<string, string>;
export type Spot = readonly [lat: number, lon: number];

export const MILES = [10, 25, 50, 100] as const;
/** The distance a typed city starts with: what most people would drive. */
export const NEARBY = 25;

/** One spelling per city: "St. Louis" and "Saint Louis", "Coeur d'Alene" and "Coeur d’Alene". */
export const cityKey = (name: string): string =>
  name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\bst\.? /g, 'saint ').replace(/\bft\.? /g, 'fort ').replace(/\bmt\.? /g, 'mount ').replace(/[^a-z0-9]+/g, ' ').trim();

export function readCities(file: CityFile): Map<string, Spot> {
  const spots = new Map<string, Spot>();
  for (const [state, cities] of Object.entries(file)) {
    for (const c of cities.split(';')) {
      const [name, lat, lon] = c.split(',');
      spots.set(`${name}, ${state}`, [Number(lat) / 100, Number(lon) / 100]);
    }
  }
  return spots;
}

/** Where "Dallas, TX" is; undefined for a place the list doesn't have ("All of Texas"). */
export function spotOf(spots: ReadonlyMap<string, Spot>, place: string): Spot | undefined {
  const m = /^(.+), ([A-Z]{2})$/.exec(place);
  if (!m) return undefined;
  const name = cityKey(m[1]!);
  // "New York City, NY" is listed as New York, and "Park City, UT" under its full name.
  return spots.get(`${name}, ${m[2]}`) ?? spots.get(`${name.replace(/ city$/, '')}, ${m[2]}`);
}

const RAD = Math.PI / 180;
export function milesBetween(a: Spot, b: Spot): number {
  const h = Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2;
  return 7918 * Math.asin(Math.sqrt(h));
}
