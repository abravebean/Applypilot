/**
 * Federal jobs name their occupation by a number everyone in the government uses ("Job series: 5716 Engineering Equipment
 * Operating"), which says better than a title what kind of work it is: that one drives a digger. Series that hold all
 * sorts of work (0301, 0343, 1101) are left to the title.
 */
import type { Field, IndexedJob } from '@applypilot/crawler/src/types.ts';

const SERIES: ReadonlyArray<readonly [Field, RegExp]> = [
  ['security', /^(?:0007|008[0-6]|0132|0456|180[12]|1811|1881|189[56])$/],
  ['hospitality', /^(?:0030|018[89]|1667|74\d\d)$/],
  ['healthcare', /^(?:018[0-6]|06(?!73)\d\d|070[14])$/],
  ['people', /^02\d\d$/],
  ['admin', /^(?:0305|0318|0326|0335|0341|0344)$/],
  ['finance', /^(?:05\d\d|1165)$/],
  ['engineering', /^08\d\d$/],
  ['legal', /^09\d\d$/],
  ['marketing', /^(?:1035|1082)$/],
  ['operations', /^(?:0346|110[25]|1150|117[03]|16(?!67)\d\d|20(?!91)\d\d|21(?!81)\d\d)$/],
  ['science', /^(?:04(?!56)\d\d|13(?!73)\d\d)$/],
  ['software', /^1550$/],
  ['data', /^15(?!50)\d\d$/],
  ['education', /^17\d\d$/],
  ['qa', /^1910$/],
  ['trades', /^(?:2[5-9]|3(?!566)\d|[45]\d|6(?!914)\d|7[0-2]|8\d)\d\d$/],
];

export function fieldBySeries(raw: Pick<IndexedJob, 'ats' | 'description'>, byTitle: Field): Field {
  const series = raw.ats === 'usajobs' ? /^Job series: (\d{4})\b/m.exec(raw.description)?.[1] : undefined;
  if (!series) return byTitle;
  // All kinds of clerks and helpers.
  if (series === '0303') return /^(?:other|product|trades)$/.test(byTitle) ? 'admin' : byTitle;
  if (/^16/.test(series) && byTitle === 'hospitality') return byTitle;
  if (/^22/.test(series)) return /^(?:other|operations|product|people)$/.test(byTitle) ? 'it' : byTitle;
  return SERIES.find(([, codes]) => codes.test(series))?.[0] ?? byTitle;
}
