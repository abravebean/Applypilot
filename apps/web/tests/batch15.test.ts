/** What a posting says about visas, degrees and contracts; search short forms; the index's new columns; Word resumes. */
import { describe, expect, it } from 'vitest';
import { parseResume } from '@applypilot/core/onboard/parse-resume.ts';
import { docxLines, docxXmlLines } from '../src/docx.ts';
import { docx } from './make-docx.ts';
import { decodeIndex, degreeOf, DEFAULT_FILTERS, wpOf, stateNamed, STATEWIDE, encodeIndex, filtersFromQuery, filtersToQuery, FLAG, kindsOf, matches, postingFlags, type Job } from '../src/shared.ts';

const today = '2026-12-16';
const job = (over: Partial<Job>): Job => ({
  id: 'abc1234defg567', title: 'Registered Nurse', company: 'Hope Hospital', location: 'Dallas, TX', moreLocations: 0, states: ['TX'], country: 'us',
  workplace: 'onsite', field: 'healthcare', level: 'mid', pay: null, posted: today, skills: [], yearsMin: null, place: 'Dallas, TX', otherPlaces: [], ...over,
});

describe('postingFlags: only what the posting itself says', () => {
  it('reads "won\'t sponsor" before "sponsorship"', () => {
    expect(postingFlags('We are unable to sponsor or take over sponsorship of an employment visa.')).toBe(FLAG.noSponsor);
    expect(postingFlags('Visa sponsorship is not available for this role.')).toBe(FLAG.noSponsor);
    expect(postingFlags('H-1B sponsorship available for the right candidate.')).toBe(FLAG.sponsors);
    expect(postingFlags('Great benefits and a friendly team.')).toBe(0);
  });
  it('no degree only when it says so; "or equivalent experience" is not enough', () => {
    expect(postingFlags('No college degree required. We train you.')).toBe(FLAG.noDegree);
    expect(postingFlags("Bachelor's degree or equivalent experience.")).toBe(0);
  });
  it('a contract or temporary role named in the text', () => {
    expect(postingFlags('This is a 6-month contract position with a chance to convert.') & FLAG.contract).toBeTruthy();
    expect(postingFlags('This is a temporary assignment covering a leave.') & FLAG.contract).toBeTruthy();
    expect(postingFlags('You will review vendor contracts.') & FLAG.contract).toBe(0);
    for (const ends of ['Contract Duration: 12 months, starting in January.', 'Contract Length - 13 weeks', 'Contract Duration\nBase Period: 1 January 2027 to 31 December 2027', 'We need a pharmacist for a 3-month contract.', 'This is a W2 contract.']) expect(postingFlags(ends) & FLAG.contract, ends).toBeTruthy();
    // A customer's contract, a school's year, and what the job isn't.
    for (const not of ['Track renewals early and forecast them by product and contract term.', 'Contract Length: 260 Days', 'Contract Duration: Permanent', 'This is a 9.5 month contract position with benefits.', 'This is not a 1099 contract position.', "W-2 advantages you won’t find with 1099 contract work."])
      expect(postingFlags(not) & FLAG.contract, not).toBe(0);
    expect(kindsOf({ title: 'Dental Assistant', level: 'mid', flags: FLAG.contract })).toEqual(['contract']);
    expect(kindsOf({ title: 'Dental Assistant', level: 'mid' })).toEqual(['full']);
  });
  it('a posting that says it is not remote is on-site', () => {
    for (const said of ['Shift: Day\nWork From Home 100%: No\nPay Ranges: 44.26', 'Remote: No\nWe hire a car washer.', 'Remote Positions: No', 'This is not a virtual/remote position.', '*Not a remote position*', 'This position is not remote, it is located in Washington.', 'Remote work eligible: No', 'Position is not eligible for remote work', 'No remote or hybrid options.', 'Remote and/or hybrid: see below. This is not a remote or hybrid position.'])
      expect([said, postingFlags(said) & FLAG.onsite]).toEqual([said, FLAG.onsite]);
    for (const other of ['This role is not fully remote.', 'Support remote sites: No. 5 and No. 7', 'Manage remote teams.', 'We do not require remote sensing skills.', 'Travel Required: No']) expect([other, postingFlags(other) & FLAG.onsite]).toEqual([other, 0]);
  });
});

describe('filters', () => {
  it('visa and degree filters, and they live in the URL', () => {
    const won = job({ id: 'a1', flags: FLAG.noSponsor });
    const will = job({ id: 'a2', flags: FLAG.sponsors | FLAG.noDegree });
    const quiet = job({ id: 'a3' });
    const pass = (q: string) => [won, will, quiet].filter((j) => matches(j, filtersFromQuery(q), today)).map((j) => j.id);
    expect(pass('?visa=ok')).toEqual(['a2', 'a3']);
    expect(pass('?visa=yes')).toEqual(['a2']);
    expect(pass('?nodegree=1')).toEqual(['a2']);
    expect(filtersToQuery({ ...DEFAULT_FILTERS, visa: 'ok', noDegree: true })).toContain('visa=ok&nodegree=1');
  });
  it('no experience required: only postings that say so, in the URL and through the index', () => {
    const says = job({ id: 'x1', flags: FLAG.noExperience | FLAG.noDegree });
    const quiet = job({ id: 'x2' });
    const back = decodeIndex(JSON.parse(JSON.stringify(encodeIndex([says, quiet], today))));
    expect(back.filter((j) => matches(j, filtersFromQuery('?noexp=1'), today)).map((j) => j.id)).toEqual(['x1']);
    expect(degreeOf({ flags: FLAG.noExperience })).toBeNull(); // its bit is no degree level
    expect(filtersToQuery({ ...DEFAULT_FILTERS, noExperience: true })).toContain('noexp=1');
    expect(filtersToQuery(DEFAULT_FILTERS)).not.toContain('noexp');
  });
  it('degree filter: at or below the level, unreadable kept unless hidden, in the URL', () => {
    const none = job({ id: 'd0', flags: postingFlags('No degree required.') });
    const assoc = job({ id: 'd1', flags: postingFlags("Requirements:\n- Associate degree required.") });
    const bach = job({ id: 'd2', flags: postingFlags("Requirements:\n- Bachelor's degree required.") });
    const mast = job({ id: 'd3', flags: postingFlags("Requirements:\n- Master's degree in nursing required.") });
    const phd = job({ id: 'd4', flags: postingFlags('Requirements:\n- PhD in physics required.') });
    const quiet = job({ id: 'd5', flags: postingFlags("Requirements:\n- Bachelor's degree or equivalent experience.") });
    const all = [none, assoc, bach, mast, phd, quiet];
    const pass = (q: string) => all.filter((j) => matches(j, filtersFromQuery(q), today)).map((j) => j.id);
    expect(pass('?degree=none')).toEqual(['d0', 'd5']);
    expect(pass('?degree=associate')).toEqual(['d0', 'd1', 'd5']);
    expect(pass('?degree=bachelor')).toEqual(['d0', 'd1', 'd2', 'd5']);
    expect(pass('?degree=master')).toEqual(['d0', 'd1', 'd2', 'd3', 'd5']);
    expect(pass('?degree=phd')).toEqual(['d0', 'd1', 'd2', 'd3', 'd4', 'd5']);
    expect(pass('?degree=master&degreeunk=0')).toEqual(['d0', 'd1', 'd2', 'd3']);
    expect(pass('')).toHaveLength(6);
    expect(pass('?degree=junk')).toHaveLength(6);
    expect(filtersToQuery({ ...DEFAULT_FILTERS, degree: 'master', degreeUnknown: false })).toContain('degree=master&degreeunk=0');
    expect(filtersToQuery({ ...DEFAULT_FILTERS, degree: 'master', degreeUnknown: true })).not.toContain('degreeunk');
    expect(filtersToQuery(DEFAULT_FILTERS)).not.toContain('degree');
  });
  it('degree level survives the index and sits in the flags column (no extra column)', () => {
    const j = job({ id: 'e1', flags: postingFlags("Requirements:\n- Master's degree required.") | FLAG.sponsors });
    expect(degreeOf(j)).toBe(3);
    const back = decodeIndex(encodeIndex([j], today))[0]!;
    expect(degreeOf(back)).toBe(3);
    expect(degreeOf({ flags: FLAG.noDegree })).toBe(0);
    expect(degreeOf({})).toBeNull();
    expect(degreeOf({ flags: FLAG.noDegree | (2 << 6) })).toBeNull(); // says both: not guessed
  });
  it('short forms find the written-out title', () => {
    const f = (q: string) => ({ ...DEFAULT_FILTERS, q });
    expect(matches(job({}), f('rn'), today)).toBe(true);
    expect(matches(job({ title: 'Software Engineer II' }), f('swe dallas'), today)).toBe(true);
    expect(matches(job({ title: 'Certified Nursing Assistant' }), f('cna'), today)).toBe(true);
    expect(matches(job({ title: 'Accountant' }), f('rn'), today)).toBe(false);
  });
});

describe('index file: first-seen day and flags', () => {
  it('round-trips, and jobs without them stay as before', () => {
    const jobs = [job({ id: 'a1', firstSeen: '2026-12-10', flags: FLAG.noDegree }), job({ id: 'a2' }), job({ id: 'a3', otherPlaces: ['Austin, TX'], firstSeen: '2026-12-01' })];
    const back = decodeIndex(JSON.parse(JSON.stringify(encodeIndex(jobs, today))));
    expect(back.map((j) => [j.firstSeen, j.flags, j.otherPlaces])).toEqual([['2026-12-10', FLAG.noDegree, []], [undefined, undefined, []], ['2026-12-01', undefined, ['Austin, TX']]]);
  });
});

describe('Word resumes', () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>Maria Lopez</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Dental </w:t></w:r><w:r><w:t>Assistant &amp; X-ray tech</w:t></w:r></w:p><w:p></w:p><w:p><w:r><w:t>2019</w:t></w:r><w:r><w:tab/><w:t>2024</w:t></w:r></w:p></w:body></w:document>';
  it('paragraphs become lines, entities decoded, empty ones dropped', () => {
    expect(docxXmlLines(xml).map((l) => l.text)).toEqual(['Maria Lopez', 'Dental Assistant & X-ray tech', '2019 2024']);
  });
  const p = (text: string, style = '', run = '') => `<w:p>${style ? `<w:pPr>${style}</w:pPr>` : ''}<w:r>${run ? `<w:rPr>${run}</w:rPr>` : ''}<w:t>${text}</w:t></w:r></w:p>`;
  const LIST = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr>';
  const STYLES = '<w:styles><w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Tight"><w:name w:val="Tight"/><w:basedOn w:val="ListBullet"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>';

  it('list points are points, by their own mark or their style, and tabs stay columns', () => {
    const doc = `<w:body>${p('Riley Quinn')}${p('Experience', '<w:pStyle w:val="Heading1"/>')}<w:p><w:r><w:t>Baker</w:t><w:tab/><w:t>2019 – Present</w:t></w:r></w:p>${p('Oat House, Reno, NV')}${p('Baked 90 loaves a day', LIST)}${p('Trained 4 bakers', '<w:pStyle w:val="ListBullet"/>')}${p('Kept the oven log', '<w:pStyle w:val="Tight"/>')}${p('My Side Things', '<w:pStyle w:val="Heading1"/>')}${p('Pottery')}</w:body>`;
    const m = parseResume(docxXmlLines(doc, STYLES)).master;
    expect(m.experience.map((e) => [e.title, e.company, e.location, e.start, e.end, e.bullets.map((b) => b.text)])).toEqual([
      ['Baker', 'Oat House', 'Reno, NV', '2019', 'present', ['Baked 90 loaves a day', 'Trained 4 bakers', 'Kept the oven log']],
    ]);
    expect(m.sections!.map((s) => s.heading)).toEqual(['Experience', 'My Side Things']);
  });

  it('tables: dates beside a job are one row, and a sidebar is read apart from the main column', () => {
    const cell = (...ps: string[]) => `<w:tc>${ps.join('')}</w:tc>`;
    const table = (...cells: string[]) => `<w:tbl><w:tr>${cells.join('')}</w:tr></w:tbl>`;
    const rows = `<w:body>${p('Riley Quinn')}${p('EXPERIENCE')}${table(cell(p('2019 – Present')), cell(p('Line Cook'), p('Sample Diner, Reno, NV'), p('Cooked 150 covers', LIST)))}${p('SKILLS')}${table(cell(p('Grill')), cell(p('Prep')))}</w:body>`;
    const a = parseResume(docxXmlLines(rows)).master;
    expect(a.experience.map((e) => [e.title, e.company, e.start, e.bullets.length])).toEqual([['Line Cook', 'Sample Diner', '2019', 1]]);
    expect(a.skills[0]!.items).toEqual(['Grill', 'Prep']);
    const side = `<w:body>${table(cell(p('Riley Quinn'), p('Skills'), p('Grill, Prep')), cell(p('Experience'), p('Line Cook | Sample Diner | 2019 – 2021'), p('Cooked', LIST)))}</w:body>`;
    const b = parseResume(docxXmlLines(side)).master;
    expect(b.sections!.map((s) => s.heading)).toEqual(['Skills', 'Experience']);
    expect(b.contact.name).toBe('Riley Quinn');
  });

  it('a contact column with no heading, and a deleted paragraph mark, take nothing with them', () => {
    const cell = (...ps: string[]) => `<w:tc>${ps.join('')}</w:tc>`;
    const doc = `<w:body>${p('Riley Quinn')}<w:p><w:pPr><w:rPr><w:del w:id="1" w:author="a"/></w:rPr></w:pPr><w:r><w:t>Line Cook</w:t></w:r></w:p><w:tbl><w:tr>${cell(p('riley@example.com'), p('Reno, NV'))}${cell(p('EXPERIENCE'), p('Analyst | Acme Corp | 2019 - 2022'), p('Built reports', LIST))}</w:tr></w:tbl><w:p><w:del w:id="2"><w:r><w:delText>x</w:delText></w:r></w:del></w:p></w:body>`;
    const m = parseResume(docxXmlLines(doc)).master;
    expect(m.contact).toMatchObject({ name: 'Riley Quinn', headline: 'Line Cook', email: 'riley@example.com', location: 'Reno, NV' });
    expect(m.experience.map((e) => [e.title, e.company, e.bullets.length])).toEqual([['Analyst', 'Acme Corp', 1]]);
  });

  it('a text box is read once, though Word writes it twice, and deleted words are not read', () => {
    const box = `<w:txbxContent>${p('riley@example.com')}</w:txbxContent>`;
    const doc = `<w:body><w:p><w:r><mc:AlternateContent><mc:Choice>${box}</mc:Choice><mc:Fallback>${box}</mc:Fallback></mc:AlternateContent></w:r><w:r><w:t>Riley Quinn</w:t></w:r><w:del w:id="1"><w:r><w:delText>Old</w:delText></w:r></w:del></w:p></w:body>`;
    expect(docxXmlLines(doc).map((l) => l.text)).toEqual(['Riley Quinn', 'riley@example.com']);
  });

  it('reads the text out of a real zip', async () => {
    expect((await docxLines(docx(xml))).map((l) => l.text)).toEqual(['Maria Lopez', 'Dental Assistant & X-ray tech', '2019 2024']);
    await expect(docxLines(new TextEncoder().encode('%PDF-1.7'))).rejects.toThrow(/not a \.docx/);
  });
});

describe('any city: a whole state', () => {
  it('a state on its own names the state; "All of Texas" keeps every Texas job', () => {
    expect(stateNamed('texas')).toBe('Texas');
    expect(stateNamed('TX')).toBe('Texas');
    expect(stateNamed('Frisco')).toBe('');
    const f = { ...DEFAULT_FILTERS, places: [STATEWIDE('Texas')] };
    expect(matches(job({ place: '', location: 'Frisco, TX', states: ['TX'] }), f, today)).toBe(true);
    expect(matches(job({ place: 'Denver, CO', location: 'Denver, CO', states: ['CO'] }), f, today)).toBe(false);
  });
});

describe('workplace: on-site only when said', () => {
  it('a place with no word on where you work is "Not stated"; "on-site" in the posting makes it On-site', () => {
    expect(wpOf({ workplace: 'onsite', flags: 0 })).toBe('unstated');
    expect(wpOf({ workplace: 'onsite', flags: postingFlags('This role is on-site in Dallas.') })).toBe('onsite');
    expect(wpOf({ workplace: 'remote' })).toBe('remote');
    const f = { ...DEFAULT_FILTERS, workplaces: ['unstated' as const] };
    expect(matches(job({ workplace: 'onsite' }), f, today)).toBe(true);
    expect(filtersFromQuery('?workplace=unstated').workplaces).toEqual(['unstated']);
  });
});
