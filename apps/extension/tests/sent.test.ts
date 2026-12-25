import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { deleteAllData, KEYS, memoryKV } from '../src/store.ts';
import { cannotKeep, getOwnResume, saveOwnResume } from '../src/own-resume.ts';
import { postingUrl } from '../src/filler/posting.ts';
import { getConfig, saveSetup } from '../src/profile.ts';
import { hidePrivate, listSent, removeSent, saveSent, type SentPage } from '../src/sent.ts';
import { tailorPosting } from '../src/tailor.ts';
import { nurseSetup } from './helpers.ts';

const page = (more: Partial<SentPage>): SentPage => ({ url: 'https://jobs.example.com/acme/jobs/4412/apply', final: true, title: 'Night Nurse', company: 'Harbor Clinic', answers: [], ...more });
const q = (label: string, value: string, step = '') => ({ key: [step, label].filter(Boolean).join(' | '), label, value });

describe('a copy of what she sent', () => {
  it('keeps the answers of a sent form by job, newest first, with the resume that went with it', async () => {
    const [kv, drafts] = [memoryKV(), memoryKV()];
    await saveSent(kv, drafts, page({ answers: [q('First Name', 'Maria'), q('Favorite bird', 'Wren'), q('LinkedIn', '')], resume: { name: 'Maria_Lopez_Resume.pdf', made: true } }), new Date('2026-12-20T10:00:00Z'));
    await saveSent(kv, drafts, page({ url: 'https://jobs.example.com/acme/jobs/5000/apply', title: 'Day Nurse', answers: [q('First Name', 'Maria')] }), new Date('2026-12-21T10:00:00Z'));
    const sent = await listSent(kv);
    expect(sent.map((f) => [f.title, f.company, f.at])).toEqual([['Day Nurse', 'Harbor Clinic', '2026-12-21T10:00:00.000Z'], ['Night Nurse', 'Harbor Clinic', '2026-12-20T10:00:00.000Z']]);
    expect(sent[1]!.answers).toEqual([q('First Name', 'Maria'), q('Favorite bird', 'Wren')]); // a blank is not an answer
    expect(sent[1]!.resume).toEqual({ name: 'Maria_Lopez_Resume.pdf', made: true });
  });

  it('never writes down health, demographic or ID answers, only that they were answered', async () => {
    const [kv, drafts] = [memoryKV(), memoryKV()];
    await saveSent(kv, drafts, page({ answers: [q('Gender', 'Female'), q('Disability Status', 'Yes, I have a disability'), q('Social Security number', '123-45-6789'), q('Anything else?', 'My SSN is 123-45-6789'), q('I agree to the privacy policy', 'ticked')] }));
    // Without the random ids: one ended in "6789" by chance.
    const stored = JSON.stringify(kv.data).replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'id');
    expect(stored).not.toMatch(/Female|I have a disability|6789/);
    expect((await listSent(kv))[0]!.answers.map((a) => [a.label, a.value, a.hidden ?? false])).toEqual([
      ['Gender', '', true], ['Disability Status', '', true], ['Social Security number', '', true], ['Anything else?', '', true], ['I agree to the privacy policy', 'ticked', false],
    ]);
  });

  it('takes out an answer kept before the rule knew it is private', async () => {
    const old = { id: '1', url: 'https://jobs.example.com/acme/jobs/4412', title: 'Night Nurse', company: 'Harbor Clinic', at: '2026-12-20T00:00:00.000Z', answers: [q('Driver’s License #', 'X000'), q('Favorite bird', 'Wren')] };
    const kv = memoryKV({ sent: [old] });
    await hidePrivate(kv);
    expect((await listSent(kv))[0]!.answers).toEqual([{ ...q('Driver’s License #', ''), hidden: true }, q('Favorite bird', 'Wren')]);
  });

  it('gathers the pages of a long form and counts it only once Submit is pressed', async () => {
    const [kv, drafts] = [memoryKV(), memoryKV()];
    const url = 'https://acme.wd5.myworkdayjobs.com/en-US/careers/job/Denver/Night-Nurse_R-4412/apply';
    await saveSent(kv, drafts, page({ url, final: false, answers: [q('First Name', 'Maria', 'My Information')], resume: { name: 'own.pdf', made: false } }));
    await saveSent(kv, drafts, page({ url, final: false, title: '', answers: [q('Are you 18?', 'Yes', 'Questions')] }));
    expect(await listSent(kv)).toEqual([]);
    expect(kv.data).toEqual({}); // nothing on disk for a form she may never send
    await saveSent(kv, drafts, page({ url, title: '', answers: [] }));
    const [form] = await listSent(kv);
    expect(form!.answers.map((a) => a.key)).toEqual(['My Information | First Name', 'Questions | Are you 18?']);
    expect(form).toMatchObject({ title: 'Night Nurse', resume: { name: 'own.pdf', made: false } });
    expect(await drafts.get(KEYS.sent)).toEqual([]);
  });

  it('keeps one copy when Submit is pressed again after a fix, and nothing for an empty form', async () => {
    const [kv, drafts] = [memoryKV(), memoryKV()];
    await saveSent(kv, drafts, page({ answers: [] }));
    expect(await listSent(kv)).toEqual([]);
    await saveSent(kv, drafts, page({ answers: [q('Email', 'maria@'), q('Favorite bird', 'Wren')] }));
    await saveSent(kv, drafts, page({ answers: [q('Email', 'maria.lopez@example.com'), q('Favorite bird', 'Wren')] }));
    const sent = await listSent(kv);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.answers[0]!.value).toBe('maria.lopez@example.com');
  });

  it('removes one form on request, keeps at most 300, and goes with "Delete all my data"', async () => {
    const [kv, drafts] = [memoryKV(), memoryKV()];
    for (let i = 0; i < 303; i++) await saveSent(kv, drafts, page({ url: `https://jobs.example.com/acme/jobs/${1000 + i}/apply`, answers: [q('First Name', 'Maria')] }));
    const sent = await listSent(kv);
    expect(sent).toHaveLength(300);
    expect(sent[0]!.url).toContain('/1302/');
    await removeSent(kv, sent[0]!.id);
    expect((await listSent(kv)).map((f) => f.id)).not.toContain(sent[0]!.id);
    await saveOwnResume(kv, { name: 'mine.pdf', base64: 'JVBERg==' });
    await deleteAllData(kv);
    expect(kv.data).toEqual({});
  });
});

describe('her own resume file', () => {
  it('keeps a PDF or Word file as it is, and says why another can\'t be kept', async () => {
    const kv = memoryKV();
    await saveOwnResume(kv, { name: 'Maria Lopez.docx', base64: 'UEs=' });
    expect(await getOwnResume(kv)).toEqual({ name: 'Maria Lopez.docx', base64: 'UEs=' });
    expect(cannotKeep('resume.pages', 10)).toBe('Choose a PDF or Word file.');
    expect(cannotKeep('resume.pdf', 0)).toBe('That file is empty.');
    expect(cannotKeep('resume.pdf', 4_000_000)).toMatch(/over 3 MB/);
    await expect(saveOwnResume(kv, { name: 'photo.png', base64: 'AAAA' })).rejects.toThrow('Choose a PDF or Word file.');
  });
});

describe('a resume for a posting read on the form\'s page', () => {
  it('finds the posting a form belongs to only when the address names one job', () => {
    expect(postingUrl('https://jobs.lever.co/acme/7a1b2c3d-0000-4000-8000-000000000000/apply')).toBe('https://jobs.lever.co/acme/7a1b2c3d-0000-4000-8000-000000000000');
    expect(postingUrl('https://jobs.ashbyhq.com/acme/7a1b2c3d-0000-4000-8000-000000000000/application?utm=x')).toBe('https://jobs.ashbyhq.com/acme/7a1b2c3d-0000-4000-8000-000000000000');
    expect(postingUrl('https://job-boards.greenhouse.io/embed/job_app?for=acme&token=4412')).toBe('https://job-boards.greenhouse.io/acme/jobs/4412');
    expect(postingUrl('https://example.com/careers/apply')).toBeNull();
    expect(postingUrl('https://example.com/jobs/4412')).toBeNull(); // this page is the posting, or nothing is
    expect(postingUrl('not an address')).toBeNull();
  });

  it('is one page built only from her own lines', async () => {
    const kv = memoryKV();
    const setup = await saveSetup(kv, await nurseSetup());
    const pdf = await tailorPosting((await getConfig(kv))!, { title: 'Night Nurse, Telemetry', company: 'Harbor Clinic', text: 'Responsibilities\n- Monitor cardiac rhythms on a telemetry unit\n- IV therapy\nRequirements\n- Active RN license, BLS and ACLS, Epic EHR' });
    expect(pdf).not.toBeNull();
    expect((await PDFDocument.load(pdf!)).getPageCount()).toBe(1);
    expect(setup.master.experience.length).toBeGreaterThan(0);
  });
});
