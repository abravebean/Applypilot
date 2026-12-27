import { describe, expect, it } from 'vitest';
import { HttpError } from '@applypilot/core/discovery/http.ts';
import { indexPostings, probeUrl } from '../src/crawl.ts';
import { seedsFromCdx } from '../src/commoncrawl.ts';
import { deadlineOf } from '@applypilot/core/discovery/deadline.ts';
import { staffOnly } from '../src/open.ts';
import { seedsFromText } from '../src/seeds.ts';
import { applitrack, parseAppliTrack, parseDistrict, writtenBy } from '../src/sources/applitrack.ts';
import { hostOf } from '../src/sources/index.ts';
import { trustedUrl } from '../src/trust.ts';

const seed = { ats: 'applitrack' as const, slug: 'pinehollow' };
const TODAY = '2026-12-26';
const line = (label: string, value: string) => `<li><span class="label" > ${label}: </span><br/>&nbsp;&nbsp;<span class="normal">${value}</span><br/><br/></li>`;
interface Shape { id?: string; title?: string; type?: string; posted?: string; at?: string; more?: string; text?: string; folded?: boolean; apply?: string }
/** One job the way AppliTrack writes it. */
const job = ({ id = '186', title = 'Bus Driver', type = "<span class='normal'>Transportation/</span><span class='normal'>Bus Driver</span>", posted = '12/14/2026', at = 'Maple Elementary School', more = '', text = "<p>Drive the district's buses.</p><p>$24.50 per hour</p>", folded = true, apply = 'applyFor(' }: Shape = {}) =>
  `<p align=center id='p${id}_h'><span class='ListHeader'>Openings as of 12/26/2026<br/></span></p><ul class='postingsList' id='p${id}_'><table class='title'><tr><td id='wrapword' style='width: 950px;'>${title}</td><td><span class='title2'> JobID: ${id} <input type='button' value=' Apply ' onclick="${apply}'${id}','x')" /></span></td></tr></table><div style='position:relative;'><li><span class='label'>Position Type:</span><br/>&nbsp;&nbsp;${type}<br/><br/></li>${line('Date Posted', posted)}${line('Location', at)}${more}<span>&nbsp&nbsp</span>${folded ? `<span class="label" >Additional Information: &nbsp;</span><span class="normal"><a href="javascript:void(toggle_block('DescriptionText${id}_'))"><u>Show/Hide</u></a></span><br/><span id='DescriptionText${id}_' style='display:none;'>` : ''}<span class="normal">${text}</span><br /><img src='https://www.applitrack.com/clear.gif' height=8><br /></span><br/><div class='label' align='right'><a href='#'>Email To A Friend</a></div></div></ul>`;
const script = (...jobs: string[]) => `function a(){return 'x'}\ndocument.write('<div>');\n${jobs.map((j) => `document.write('${j.replace(/'/g, "\\'")}');`).join('\n')}`;
const read = (...jobs: Shape[]) => parseAppliTrack(script(...jobs.map(job)), 'pinehollow', { name: 'Pine Hollow School District', place: 'Milford, PA' }, TODAY);
const page = (town: string, street = '1 Main Street') => `<title>Pine Hollow School District - Frontline Recruitment</title><li>Springfield, IL 62701</li><ul id="contactInfo" class="menu"> <li><a href='http://x.example' target='_blank'>Pine Hollow School District</a></li><li><a href='https://maps.google.com/?q=loc:1 Main' target='_blank'>${street} </a><li>${town}</li></ul>`;

describe('AppliTrack, where school districts post jobs', () => {
  it('joins what the script writes, across quotes and calls', () => {
    expect(writtenBy(String.raw`document.write('<a href=\'x\'>It\'s'); var h = 'no'; document.write(' <\/a> C:\\');`)).toBe("<a href='x'>It's </a> C:\\");
    expect(writtenBy("document.write('never ends")).toBe('never ends');
  });

  it('reads title, town, school, kind, day, text and link', () => {
    const [p] = read({});
    expect(p).toMatchObject({ sourceJobId: '186', title: 'Bus Driver', locations: ['Milford, PA'], postedAt: '2026-12-14' });
    expect(p!.description).toBe("Kind of job: Transportation, Bus Driver\nSchool or building: Maple Elementary School (the town shown is the district office's)\n\nDrive the district's buses.\n$24.50 per hour");
    expect(trustedUrl(seed, p!)).toBe(p!.url);
    expect(trustedUrl({ ...seed, slug: 'other' }, p!)).toBeNull();
    expect(trustedUrl(seed, { ...p!, sourceJobId: '187' })).toBeNull();
  });

  it('reads a text that is not folded away, and each job’s own', () => {
    const [a, b] = read({ folded: false, text: 'Cook lunch.' }, { id: '9', title: 'Nurse &amp; Aide', at: 'District Wide', type: "<span class='normal'>Health</span>" });
    expect(a!.description).toMatch(/Cook lunch\.$/);
    expect(b).toMatchObject({ sourceJobId: '9', title: 'Nurse & Aide' });
    expect(b!.description).toMatch(/^Kind of job: Health\n\nDrive/);
  });

  it('says the last day to apply, and leaves out jobs past it', () => {
    expect(read({ more: line('Closing Date', '12/25/2026') })).toEqual([]);
    expect(deadlineOf(read({ more: line('Closing Date', '01/15/2027') })[0]!.description, '2026-12-14')).toBe('2027-01-15');
    expect(read({ more: line('Closing Date', 'Until filled') })[0]!.description).not.toMatch(/deadline/i);
  });

  it('on a board districts share: names the district, claims only the state, and skips jobs of districts with their own', () => {
    const more = "<li><span class='label'>District:</span><br/>&nbsp&nbsp;<span class='normal'><a href='http://x.example/'>Oak Valley Schools</a></span></li>";
    expect(read({ more })[0]).toMatchObject({ company: 'Oak Valley Schools', locations: ['Pennsylvania, United States'] });
    expect(read({ more, apply: "applyForOutsideDistrict('OAK'," })).toEqual([]);
  });

  it('speaks of the town shown only when a town is shown', () => {
    const [p] = parseAppliTrack(script(job({})), 'pinehollow', { name: 'Pine Hollow School District', place: 'Indiana' }, TODAY);
    expect(p!.description).toMatch(/^Kind of job: .+\nSchool or building: Maple Elementary School\n/);
  });

  it('takes the town from the foot of the district’s page', () => {
    expect(parseDistrict(page('GAINESVILLE, GA 30505'))).toEqual({ name: 'Pine Hollow School District', place: 'Gainesville, GA' });
    expect(parseDistrict(page("Coeur d'Alene, ID 83814")).place).toBe("Coeur d'Alene, ID");
    expect(parseDistrict(page('El Paso , Tx 79928')).place).toBe('El Paso, TX');
    expect(parseDistrict(page('Melfort, SK S0E1A')).place).toBe('Melfort, SK, Canada');
    // The page breaks some addresses inside the town's name.
    expect(parseDistrict(page('Hill, NC 27516', 'Pine Hollow Schools 750 S Merritt Mill Rd Chapel')).place).toBe('Chapel Hill, NC');
    expect(parseDistrict(page('Paul, MN 55130', '471 Magnolia Avenue E. St.')).place).toBe('St. Paul, MN');
    expect(parseDistrict(page('CITY, TX 79323', '501 MUSTANG DRIVE DENVER')).place).toBe('Denver City, TX');
    expect(parseDistrict(page('City, UT 84101', '1 Main Street Salt Lake')).place).toBe('Salt Lake City, UT');
    expect(parseDistrict(page('Haven, CT 06511', '1 Chapel Road Lower')).place).toBe('Haven, CT');
    expect(parseDistrict(page('Milford, ZZ 18337')).place).toBeUndefined();
    expect(parseDistrict('<title>Pine Hollow - Frontline Recruitment</title><li>Springfield, IL 62701</li>')).toEqual({ name: 'Pine Hollow' });
  });

  it('asks for the page once, keeps the town, and leaves out jobs older than 60 days', async () => {
    const asked: string[] = [];
    const http = { request: async (url: string) => (asked.push(url), new Response(url.includes('Output.asp') ? script(job(), job({ id: '2', posted: '6/30/2026' })) : page('Milford, PA 18337'))) };
    const context = { http: http as never, now: new Date(`${TODAY}T12:00:00Z`) };
    const first = await applitrack(seed, context);
    expect(first).toMatchObject({ company: 'Pine Hollow School District', siteId: 'Milford, PA' });
    expect(first.postings.map((p) => p.sourceJobId)).toEqual(['186']);
    expect(asked).toHaveLength(2);
    const again = await applitrack(seed, { ...context, siteId: first.siteId, knownCompany: first.company });
    expect(again).toEqual(first);
    expect(asked).toHaveLength(3);
    expect(indexPostings(seed, first, null, TODAY).jobs[0]).toMatchObject({ company: 'Pine Hollow School District', states: ['PA'], country: 'us' });
  });

  it('asks again while no map knows the saved town, and keeps it when the page is down', async () => {
    const at = (answer: () => Response) => applitrack(seed, { http: { request: async (url: string) => (url.includes('Output.asp') ? new Response(script(job())) : answer()) } as never, now: new Date(`${TODAY}T12:00:00Z`), siteId: 'Hill, NC', knownCompany: 'Pine Hollow School District' });
    expect((await at(() => new Response(page('Hill, NC 27516', '750 S Merritt Mill Rd Chapel')))).siteId).toBe('Chapel Hill, NC');
    expect((await at(() => { throw new HttpError(503, 'x', 'no'); })).siteId).toBe('Hill, NC');
  });

  it('keeps the jobs of a district whose page leads elsewhere, but tries again after an outage', async () => {
    const http = (status: number) => ({ request: async (url: string) => {
      if (url.includes('Output.asp')) return new Response(script(job()));
      throw new HttpError(status, url, 'no');
    } }) as never;
    expect((await applitrack(seed, { http: http(302), now: new Date(`${TODAY}T12:00:00Z`) })).postings[0]).toMatchObject({ locations: ['United States'] });
    await expect(applitrack(seed, { http: http(503), now: new Date(`${TODAY}T12:00:00Z`) })).rejects.toMatchObject({ status: 503 });
  });

  it('a page that is no job list is a missing board, not a board with no jobs', async () => {
    const http = { request: async () => new Response('<html>Sign in</html>') };
    await expect(applitrack(seed, { http: http as never, now: new Date() })).rejects.toMatchObject({ status: 404 });
  });

  it('hides a list that only current employees can join', () => {
    expect(staffOnly('Employee Transfer Pool', 'This post is ONLY for current employees in Oak Two.')).toBe(true);
    expect(staffOnly('Teacher', 'This posting is for current employees and others.')).toBe(false);
  });

  it('finds districts in links and in Common Crawl’s index', () => {
    expect(seedsFromText('https://www.applitrack.com/PineHollow/onlineapp/default.aspx?all=1 https://www.applitrack.com/clear.gif')).toEqual([seed]);
    expect(seedsFromCdx('com,applitrack)/pinehollow/onlineapp/jobpostings/view.asp?x=1 2026\ncom,applitrack)/robots.txt 2026')).toEqual([seed]);
    expect(probeUrl(seed)).toBe('https://www.applitrack.com/pinehollow/onlineapp/jobpostings/Output.asp?all=1');
    expect(hostOf(seed)).toBe('www.applitrack.com');
  });
});
