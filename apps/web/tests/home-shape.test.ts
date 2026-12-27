import { expect, it } from 'vitest';
import { FILTER_NAMES, HOME_SHAPE } from '../src/home-shape.ts';
import { filtersFromQuery, filtersToQuery } from '../src/shared.ts';

/** What the lines in the page's body leave of its classes. */
function shape(search: string, kept: Record<string, string> = {}, hash = ''): string[] {
  const names = new Set(['home', 'simple']);
  const classList = { add: (...n: string[]) => n.forEach((x) => names.add(x)), remove: (...n: string[]) => n.forEach((x) => names.delete(x)) };
  new Function('document', 'location', 'localStorage', HOME_SHAPE)({ body: { classList } }, { search, hash }, { getItem: (k: string) => kept[k] ?? null });
  return [...names];
}

const EVERY = 'q=nurse&exact=1&field=software&workplace=remote&level=entry&place=Dallas%2C+TX&within=25&state=TX&role=nurse&remote=1&type=full&term=fall&posted=7&pay=60000&payunk=1&company=Acme&region=any&visa=ok&nodegree=1&noexp=1&quick=1&train=1&shift=day&now=1&offers=health&short=1&livein=TX&degree=bachelor&degreeunk=0';

it('knows every filter an address can hold', () => {
  const written = [...new URLSearchParams(filtersToQuery(filtersFromQuery(`?${EVERY}`))).keys()];
  expect(written.length).toBeGreaterThan(24);
  expect(written.filter((n) => n !== 'sort' && !FILTER_NAMES.includes(n))).toEqual([]);
  for (const part of EVERY.split('&')) expect(shape(`?${part}`), part).toEqual([]);
});

it('the plain home page stays as it is', () => {
  for (const search of ['', '?sort=new', '?q=', '?page=1', '?utm_source=reddit', '?equipment=1']) expect(shape(search), search).toEqual(['home', 'simple']);
});

it('a search left open, a later page and a resume count too', () => {
  expect(shape('', { 'ap.search.v1': '"?q=nurse"' })).toEqual([]);
  expect(shape('?page=2')).toEqual([]);
  expect(shape('', { 'ap.profile.v1': '{"titles":[]}' })).toEqual(['home', 'simple', 'has-resume', 'for-you']);
  expect(shape('?sort=match', { 'ap.profile.v1': '{"titles":[]}' }, '#near')).toEqual(['has-resume', 'for-you']);
  expect(shape('', { 'ap.search.v1': 'not json' })).toEqual(['home', 'simple']);
});
