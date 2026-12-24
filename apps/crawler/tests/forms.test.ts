import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyMinutes } from '@applypilot/core/apply/form-time.ts';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { describe, expect, it } from 'vitest';
import { crawl, indexPostings } from '../src/crawl.ts';
import { Robots } from '../src/robots.ts';
import { bambooForm, greenhouseForm, greenhouseJobId, jazzForm, recruiteeForm } from '../src/sources/forms.ts';
import { FileStore } from '../src/store.ts';
import type { Posting, Seed } from '../src/types.ts';

// Shapes recorded from live public forms on 2026-12-24; companies and wordings made up.
const gh = (label: string, required: boolean, type: string, name = 'question_1') => ({ label, required, fields: [{ name, type }] });
const greenhouse = {
  questions: [
    gh('First Name', true, 'input_text', 'first_name'),
    gh('Last Name', true, 'input_text', 'last_name'),
    gh('Email', true, 'input_text', 'email'),
    gh('Phone', false, 'input_text', 'phone'),
    { label: 'Resume/CV', required: true, fields: [{ name: 'resume', type: 'input_file' }, { name: 'resume_text', type: 'textarea' }] },
    { label: 'Cover Letter', required: false, fields: [{ name: 'cover_letter', type: 'input_file' }, { name: 'cover_letter_text', type: 'textarea' }] },
    gh('Are you legally authorized to work in the United States?', true, 'multi_value_single_select'),
    gh('What is your desired salary?', true, 'input_text'),
    gh('Why do you want to work here?', true, 'input_text'),
    gh('Tell us about a project', true, 'textarea'),
  ],
  location_questions: [gh('Location (City)', true, 'input_text', 'location'), gh('Latitude', true, 'input_hidden', 'latitude')],
};

describe('form length', () => {
  it('Greenhouse: required questions only, the resume left out', () => {
    expect(greenhouseForm(greenhouse)).toEqual({ contact: 4, choice: 1, typed: 1, written: 2, files: 0 });
    expect(greenhouseForm({ questions: [] })).toBeNull();
    expect(greenhouseForm({})).toBeNull();
  });
  it('Greenhouse: education and required survey questions count', () => {
    const size = greenhouseForm({ questions: greenhouse.questions.slice(0, 5), education: 'education_required', demographic_questions: { questions: [{ required: true }, { required: false }] } });
    expect(size).toEqual({ contact: 3, choice: 4, typed: 0, written: 0, files: 0 });
  });
  it('Greenhouse: the job number, on its own site or the company’s', () => {
    expect(greenhouseJobId('https://job-boards.greenhouse.io/acme/jobs/123')).toBe('123');
    expect(greenhouseJobId('https://acme.com/careers?a=1&gh_jid=456')).toBe('456');
    expect(greenhouseJobId('https://acme.com/careers/jobs/789')).toBeNull();
  });
  it('BambooHR', () => {
    const f = (label: string, isRequired = true) => ({ label, isRequired });
    expect(bambooForm({ firstName: f('First Name'), lastName: f('Last Name'), email: f('Email'), state: f('State'), countryId: f('Country'), dateAvailable: f('Date Available'), desiredPay: f('Desired Pay', false), resumeFileId: f('Resume'), linkedinUrl: null, references: f('References'), genderId: [], customQuestions: [{ isRequired: true, question: 'Do you drive?', type: 'yes_no' }, { isRequired: false, question: 'More', type: 'long' }, { isRequired: true, question: 'License', type: 'file' }] })).toEqual({ contact: 5, choice: 1, typed: 1, written: 1, files: 1 });
    expect(bambooForm(undefined)).toBeNull();
  });
  it('Recruitee, and no time for a form that wants a video', () => {
    const offer = { options_cv: 'required', options_cover_letter: 'optional', options_phone: 'required', options_photo: 'off', open_questions: [{ kind: 'boolean', required: true }, { kind: 'text', required: true }, { kind: 'string', required: false }, { kind: 'infobox', required: true }] };
    expect(recruiteeForm(offer)).toEqual({ contact: 3, choice: 1, typed: 0, written: 1, files: 0 });
    expect(recruiteeForm({ ...offer, open_questions: [{ kind: 'video', required: true }] })).toBeNull();
    expect(recruiteeForm({})).toBeNull();
  });
  it('JazzHR: from the form on the job’s page', () => {
    const star = '<i class="asterisk">*</i>';
    const page = `<div class='job-form-fields'>
<div class='form-group'> <label id='resumator-firstname-label' class='control-label'>First Name${star}</label> <input type='text' name='resumator-firstname-value'/> </div>
<div class='form-group'> <label id='resumator-email-label' class='control-label'>Email Address${star}</label> <input type='email' name='resumator-email-value'/> </div>
<div class="form-group" id="resumator-address"> <label id='resumator-address-label'>Address</label> <input type="text"/><input type="text"/> </div>
<div id="resumator-resume" class='form-group'> <label id='resumator-resume-label'>Resume${star}</label> <div class="form-group none"><i>We have it.</i></div> <input type="file"/><textarea></textarea> </div>
<div class="form-group"> <label>Can you work weekends?${star}</label> <select></select> </div>
<div class="form-group"> <label>Which shifts?${star}</label> <input type="hidden"/><input type="checkbox"/><input type="checkbox"/> </div>
<div class="form-group"> <label>What motivates you?${star}</label> <textarea></textarea> </div>
</div></form>`;
    expect(jazzForm(page)).toEqual({ contact: 2, choice: 2, typed: 0, written: 1, files: 0 });
    expect(jazzForm('<p>No form here</p>')).toBeNull();
  });
  it('minutes round up and stop at the longest', () => {
    const none = { contact: 0, choice: 0, typed: 0, written: 0, files: 0 };
    expect(applyMinutes({ ...none, contact: 4 })).toBe(2);
    expect(applyMinutes({ ...none, contact: 4, choice: 9, typed: 2 })).toBe(4);
    expect(applyMinutes({ ...none, written: 40 })).toBe(31);
  });
});

describe('asking Greenhouse for the questions', () => {
  const seeds: Seed[] = [{ ats: 'greenhouse', slug: 'acme', name: 'Acme' }, { ats: 'greenhouse', slug: 'bolt', name: 'Bolt' }];
  const job = (id: number, name = 'Dallas, TX') => ({ id, title: `Nurse ${id}`, absolute_url: `https://job-boards.greenhouse.io/x/jobs/${id}`, location: { name }, content: 'Care for patients.', first_published: '2026-12-01T00:00:00Z' });
  const setup = async (answer: (id: string) => Response) => {
    const asked: string[] = [];
    const store = new FileStore(await mkdtemp(join(tmpdir(), 'forms-')));
    await store.init();
    const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    const fetchImpl = (async (input: string | URL) => {
      const url = String(input);
      const one = /boards\/(\w+)\/jobs\/(\d+)\?questions=true/.exec(url);
      asked.push(one ? `form ${one[1]} ${one[2]}` : `list ${/boards\/(\w+)/.exec(url)?.[1]}`);
      if (one) return answer(one[2]!);
      return ok({ jobs: url.includes('/acme/') ? [...Array.from({ length: 60 }, (_, i) => job(i + 1)), job(99, 'Berlin, Germany')] : [job(100)] });
    }) as typeof fetch;
    const run = (hour: string) => crawl({ seeds, store, http: new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, groups: [], retries: 0, fetchImpl, sleep: async () => {} }), robots: new Robots({}, '2026-12-09', async () => ({ status: 404, text: '' })), now: new Date(`2026-12-09T${hour}:00:00Z`), budgetMs: 60_000 });
    return { asked, store, run, ok };
  };

  it('after every list, once per job, never for jobs abroad; a closed one is not asked for again', async () => {
    const { asked, store, run } = await setup((id) => (id === '7' ? new Response('', { status: 404 }) : new Response(JSON.stringify(greenhouse), { status: 200 })));
    const report = await run('08');
    expect(asked.slice(0, 2)).toEqual(['list acme', 'list bolt']);
    expect(asked.filter((a) => a.startsWith('form'))).toHaveLength(61);
    expect(asked).not.toContain('form acme 99');
    expect(report.bySource.greenhouse).toMatchObject({ formsRead: 61, formsWaiting: 0 });
    const jobs = (await store.readBoard('greenhouse:acme'))!.jobs;
    expect(jobs.filter((j) => j.form?.written === 2)).toHaveLength(59);
    asked.length = 0;
    await run('20');
    expect(asked).toEqual([]);
  });

  it('stops a board when told to slow down, keeps its jobs, and goes on in the next run without reading the list again', async () => {
    let busy = true;
    const { asked, store, run } = await setup((id) => (busy && Number(id) !== 100 ? new Response('', { status: 429 }) : new Response(JSON.stringify(greenhouse), { status: 200 })));
    const first = await run('08');
    expect(first.boardsRead).toBe(2);
    expect(first.bySource.greenhouse!.formsWaiting).toBeGreaterThanOrEqual(60);
    expect((await store.readBoard('greenhouse:acme'))!.jobs).toHaveLength(61);
    busy = false;
    asked.length = 0;
    const second = await run('20');
    expect(asked.some((a) => a.startsWith('list'))).toBe(false);
    expect(second.bySource.greenhouse!.formsWaiting).toBe(0);
  });

  it('a later read of the list keeps what is known of the form', () => {
    const p: Posting = { sourceJobId: '1', title: 'Nurse', locations: ['Dallas, TX'], description: 'Care.', url: 'https://job-boards.greenhouse.io/x/jobs/1', postedAt: null };
    const board = indexPostings(seeds[0]!, { postings: [p] }, null, '2026-12-08');
    const form = { contact: 4, choice: 0, typed: 0, written: 0, files: 0 };
    Object.assign(board.jobs[0]!, { form, formRead: '2026-12-08' });
    const prev = { key: 'greenhouse:acme', seed: seeds[0]!, company: 'Acme', lastRead: '2026-12-08', since: '2026-12-08', lastError: null, jobs: board.jobs };
    expect(indexPostings(seeds[0]!, { postings: [p] }, prev, '2026-12-09').jobs[0]).toMatchObject({ form, formRead: '2026-12-08' });
  });
});
