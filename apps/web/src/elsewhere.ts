export const FEDERAL_GOVERNMENT = 'The federal government';

/**
 * Big employers people search for by name: many of their systems don't offer a public list, or ask not to be read, and one that is
 * read (the crawler's employer-sites.ts) can be missing for a day. Said only while no job of theirs is listed. A search for one gets the address of its own careers page, never a job board's (USAJOBS is the federal government's own). Each address was opened on 24 Dec 2026.
 */
const EMPLOYERS: ReadonlyArray<readonly [name: string, url: string, ...also: string[]]> = [
  ['7-Eleven', 'https://careers.7-eleven.com/', '7 11', 'seven eleven'],
  ['ALDI', 'https://careers.aldi.us/'],
  ['Amazon', 'https://www.amazon.jobs/'],
  ['American Airlines', 'https://jobs.aa.com/'],
  ['Apple', 'https://jobs.apple.com/'],
  ['Bank of America', 'https://careers.bankofamerica.com/', 'bofa'],
  ['Best Buy', 'https://jobs.bestbuy.com/'],
  ['Boeing', 'https://jobs.boeing.com/'],
  ['Burger King', 'https://careers.bk.com/'],
  ['Capital One', 'https://www.capitalonecareers.com/'],
  ['Chick-fil-A', 'https://www.chick-fil-a.com/careers', 'chickfila'],
  ['Chipotle', 'https://jobs.chipotle.com/'],
  ['Citi', 'https://jobs.citi.com/', 'citibank'],
  ['Comcast', 'https://jobs.comcast.com/', 'xfinity'],
  ['Costco', 'https://www.costco.com/jobs.html'],
  ['CVS Health', 'https://jobs.cvshealth.com/', 'cvs', 'cvs pharmacy'],
  ['Disney', 'https://www.disneycareers.com/', 'walt disney', 'disney world', 'disneyland'],
  ['Dollar General', 'https://careers.dollargeneral.com/'],
  ['Dollar Tree', 'https://careers.dollartree.com/', 'family dollar'],
  ['Dunkin’', 'https://careers.dunkindonuts.com/', 'dunkin donuts'],
  [FEDERAL_GOVERNMENT, 'https://www.usajobs.gov/', 'federal', 'federal government', 'us government', 'usajobs', 'usa jobs', 'tsa', 'irs', 'national park service', 'park ranger'],
  ['FedEx', 'https://careers.fedex.com/', 'fed ex'],
  ['GameStop', 'https://careers.gamestop.com/'],
  ['Google', 'https://www.google.com/about/careers/applications/'],
  ['HCA Healthcare', 'https://careers.hcahealthcare.com/'],
  ['The Home Depot', 'https://careers.homedepot.com/'],
  ['IBM', 'https://www.ibm.com/careers'],
  ['JPMorganChase', 'https://careers.jpmorgan.com/', 'chase', 'chase bank', 'jp morgan', 'jp morgan chase'],
  ['Kaiser Permanente', 'https://www.kaiserpermanentejobs.org/', 'kaiser'],
  ['Kohl’s', 'https://careers.kohls.com/'],
  ['Lockheed Martin', 'https://www.lockheedmartinjobs.com/', 'lockheed'],
  ['Lowe’s', 'https://talent.lowes.com/'],
  ['TJX: TJ Maxx, Marshalls, HomeGoods', 'https://jobs.tjx.com/', 'marshalls', 'tj maxx', 't.j. maxx', 'tjmaxx', 'tjx', 'homegoods', 'home goods'],
  ['McDonald’s', 'https://careers.mcdonalds.com/', 'mcdonald', 'mc donalds'],
  ['Meta', 'https://www.metacareers.com/', 'facebook', 'instagram'],
  ['Microsoft', 'https://careers.microsoft.com/'],
  ['Netflix', 'https://explore.jobs.netflix.net/careers'],
  ['Nike', 'https://careers.nike.com/'],
  ['NVIDIA', 'https://www.nvidia.com/en-us/about-nvidia/careers/'],
  ['O’Reilly Auto Parts', 'https://corporate.oreillyauto.com/onlineapplication', "o'reilly"],
  ['Panera Bread', 'https://careers.panerabread.com/', 'panera'],
  ['Petco', 'https://careers.petco.com/'],
  ['Publix', 'https://jobs.publix.com/'],
  ['Ross', 'https://jobs.rossstores.com/', 'ross stores', 'ross dress for less'],
  ['Sam’s Club', 'https://careers.walmart.com/'],
  ['Sephora', 'https://jobs.sephora.com/'],
  ['Southwest Airlines', 'https://careers.southwestair.com/'],
  ['Starbucks', 'https://careers.starbucks.com/'],
  ['T-Mobile', 'https://careers.t-mobile.com/'],
  ['Taco Bell', 'https://jobs.tacobell.com/'],
  ['Target', 'https://corporate.target.com/careers'],
  ['Tesla', 'https://www.tesla.com/careers'],
  ['Tractor Supply', 'https://www.tractorsupply.careers/'],
  ['Trader Joe’s', 'https://www.traderjoes.com/home/careers'],
  ['United Airlines', 'https://careers.united.com/'],
  ['UnitedHealth Group', 'https://careers.unitedhealthgroup.com/', 'optum', 'united healthcare', 'unitedhealthcare'],
  ['UPS', 'https://www.jobs-ups.com/'],
  ['USPS', 'https://about.usps.com/careers/', 'post office', 'postal service', 'us postal service', 'mail carrier', 'mailman', 'letter carrier', 'postal worker'],
  ['Verizon', 'https://mycareer.verizon.com/'],
  ['Walgreens', 'https://jobs.walgreens.com/'],
  ['Walmart', 'https://careers.walmart.com/', 'wal mart', 'walmart supercenter'],
  ['Wegmans', 'https://jobs.wegmans.com/'],
  ['Wells Fargo', 'https://www.wellsfargojobs.com/'],
  ['Wendy’s', 'https://careers.wendys.com/'],
  ['Whole Foods Market', 'https://careers.wholefoodsmarket.com/', 'whole foods'],
];

/** Names that are also plain words, or start other searches ("target marketing", "apple picking"): only on their own. */
const ALONE = new Set(['Apple', 'Target', 'chase', 'Meta', 'Ross', 'Citi', 'UPS', 'marshalls', 'optum', 'post office', 'postal service', 'mail carrier', 'letter carrier', 'federal', 'federal government', 'us government', 'usa jobs', 'tsa', 'irs', 'park ranger']);

/** Every name, read as a search is (`key`), with its employer: worked out at the first search. */
let byName: Map<string, { name: string; url: string; alone: boolean }> | undefined;

/** The big employer a search names ("walmart", "jobs at Walmart", "walmart cashier"). `key` makes a search or a name one word, to compare them. */
export function bigEmployer(search: string, key: (text: string) => string): { name: string; url: string } | null {
  byName ??= new Map(EMPLOYERS.flatMap(([name, url, ...also]) => [name, ...also].map((n) => [key(n), { name, url, alone: ALONE.has(n) }] as const)));
  const whole = byName.get(key(search));
  if (whole) return whole;
  const said = search.split(/\s+/).filter((w) => key(w));
  for (let size = Math.min(4, said.length - 1); size > 0; size--) {
    for (let at = 0; at + size <= said.length; at++) {
      const hit = byName.get(key(said.slice(at, at + size).join(' ')));
      if (hit && !hit.alone) return hit;
    }
  }
  return null;
}
