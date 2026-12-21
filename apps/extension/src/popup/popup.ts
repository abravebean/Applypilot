import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { parseResume, pdfLines, textLines, withOwnSections } from '@applypilot/core/onboard/parse-resume.ts';
import { tailorConfig } from '@applypilot/core/onboard/setup.ts';
import { tailorForJob, type TailorConfig } from '@applypilot/core/tailoring/fit.ts';
import { getConfig } from '../profile.ts';
import { renderResumePdf, resumeFileName } from '../resume-pdf.ts';
import { highlightTerms, readPostingText, scan } from '../scan.ts';
import { chromeKV, SCAN_KEYS } from '../store.ts';
import { addedText, applyAdds, exampleLines, placesFor, type ResumeAdd } from '../resume-adds.ts';

/** Toolbar popup: upload a resume once, open any job posting, press Analyze. Everything runs on this computer. */
const KEY = SCAN_KEYS.resume;
interface ScanResume { name: string; text: string; master?: MasterResume }
let lastJob: { title: string; text: string } | null = null;
let lastPdf: { pdf: Uint8Array; name: string } | null = null;
const ADDS = SCAN_KEYS.adds;
const getAdds = async () => ((await chrome.storage.local.get(ADDS))[ADDS] as ResumeAdd[] | undefined) ?? [];

/** The resume the tailoring uses: the full extension's confirmed profile, else the popup's upload. */
async function baseConfig(resume: ScanResume): Promise<TailorConfig> {
  const full = await getConfig(chromeKV);
  if (full) return full;
  // Saved before it kept its own headings: they come back from the resume's saved text.
  const master = resume.master ? withOwnSections(resume.master, resume.text) : parseResume(textLines(resume.text)).master;
  try {
    return tailorConfig(master, master.experience.map((e) => e.title));
  } catch {
    throw new Error("Couldn't read your resume's sections. Set it up once in the full extension.");
  }
}
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function loadResume(): Promise<ScanResume | undefined> {
  const r = (await chrome.storage.local.get(KEY))[KEY] as ScanResume | undefined;
  $('resume-name').textContent = r ? r.name : 'No resume yet';
  return r;
}

function say(text: string) {
  const m = $('msg');
  m.textContent = text;
  m.hidden = !text;
}

async function onFile(file: File) {
  say('');
  try {
    if (file.size > 5_000_000) throw new Error('That file is over 5 MB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const isPdf = new TextDecoder().decode(bytes.subarray(0, 5)) === '%PDF-';
    const lines = isPdf ? await pdfLines(bytes) : textLines(new TextDecoder().decode(bytes));
    const text = lines.map((l) => l.text).join('\n');
    if (text.trim().length < 100) throw new Error("Couldn't read text from that file. Try another PDF.");
    await chrome.storage.local.set({ [KEY]: { name: file.name, text, master: parseResume(lines).master } satisfies ScanResume, [ADDS]: [] });
    await loadResume();
  } catch (e) {
    say(e instanceof Error ? e.message : String(e));
  }
}

const list = (id: string, items: string[]) => $(id).replaceChildren(...items.map((t) => Object.assign(document.createElement('li'), { textContent: t })));

async function analyze() {
  say('');
  const resume = await loadResume();
  if (!resume) return say('Upload your resume first.');
  const btn = $<HTMLButtonElement>('analyze');
  btn.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined || !/^https?:/.test(tab.url ?? '')) throw new Error('Open a job posting in this tab first.');
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPostingText });
    const job = String(res?.result ?? '');
    if (job.trim().length < 200) throw new Error("Couldn't find a job description here. Select its text and try again.");
    const r = scan(`${resume.text}\n${addedText(await getAdds())}`, job, tab.title ?? '');
    if (!r.matched.length && !r.missing.length) throw new Error("Couldn't find keywords on this page.");
    $('score').textContent = String(r.score);
    $('bar').style.width = `${r.score}%`;
    list('matched', r.matched);
    $('missing').replaceChildren(...r.missing.map(() => Object.assign(document.createElement('li'), { innerHTML: '<button type="button"></button>' })));
    $('missing').querySelectorAll('button').forEach((b, i) => {
      b.textContent = `+ ${r.missing[i]}`;
      b.title = 'I have this';
      b.addEventListener('click', () => void openAdd(r.missing[i]!));
    });
    // Underline the keywords in the posting itself: green on the resume, red not yet.
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: highlightTerms, args: [r.matched, r.missing] }).catch(() => undefined);
    $('add').hidden = true;
    lastJob = { title: tab.title ?? '', text: job };
    $('intro').hidden = true;
    $('result').hidden = false;
  } catch (e) {
    say(e instanceof Error && !/Cannot access|chrome:\/\//.test(e.message) ? e.message : "This page can't be scanned. Open a job posting.");
  } finally {
    btn.disabled = false;
  }
}

/**
 * The posting text this popup just read (the fully loaded page, so nothing is blocked or cut off) goes to the
 * same one-page tailoring as the full extension: lines picked word for word from the person's own resume that
 * match the posting's keywords, the validator before and after. Missing keywords are never written in.
 * The profile from the full extension wins, since the person confirmed it there.
 */
async function tailor() {
  say('');
  const resume = await loadResume();
  if (!resume || !lastJob) return;
  const btn = $<HTMLButtonElement>('tailor');
  btn.disabled = true;
  btn.textContent = 'Building…';
  try {
    const base = await baseConfig(resume);
    const config = { ...base, master: applyAdds(base.master, await getAdds()) };
    const fit = await tailorForJob(config, { title: lastJob.title, descriptionText: lastJob.text }, renderResumePdf);
    if (!fit.ok || !fit.pdf) throw new Error(`Couldn't build a one-page resume: ${fit.violations.map((v) => v.detail).join('; ')}`);
    lastPdf = { pdf: fit.pdf, name: resumeFileName(config.master.contact.name || 'Tailored') };
    download();
    $('done').hidden = false;
    say('');
  } catch (e) {
    say(e instanceof Error ? e.message : String(e));
  } finally {
    btn.disabled = false;
    btn.textContent = lastPdf ? 'Rebuild resume' : 'Get tailored resume';
  }
}

function download() {
  if (!lastPdf) return;
  const url = URL.createObjectURL(new Blob([lastPdf.pdf as BlobPart], { type: 'application/pdf' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: lastPdf.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** "I have this": ask where the keyword belongs, in the person's own words, then rescan. */
async function openAdd(kw: string) {
  say('');
  const resume = await loadResume();
  if (!resume) return;
  let master;
  try {
    master = (await baseConfig(resume)).master;
  } catch (e) {
    return say(e instanceof Error ? e.message : String(e));
  }
  const where = $<HTMLSelectElement>('add-where');
  const line = $<HTMLInputElement>('add-line');
  $('add-kw').textContent = kw;
  where.replaceChildren(...placesFor(master).map((p) => Object.assign(document.createElement('option'), { value: p.value, textContent: p.label })));
  const ex = $('add-ex');
  const sync = async () => {
    const lines = exampleLines(applyAdds(master, await getAdds()), kw, where.value as ResumeAdd['where']);
    line.value = lines[0] ?? '';
    line.hidden = where.value === 'skills';
    ex.replaceChildren(...lines.map((l) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: l, title: 'Use this line, then edit it so it is true' });
      b.addEventListener('click', () => { line.value = l; line.focus(); });
      return b;
    }));
  };
  where.onchange = sync;
  void sync();
  $('add').hidden = false;
  $<HTMLButtonElement>('add-save').onclick = async () => {
    const w = where.value as ResumeAdd['where'];
    const text = line.value.trim();
    if (w !== 'skills' && (text.length < 8 || text.endsWith(' to'))) return say('Finish the line so it says what you did.');
    await chrome.storage.local.set({ [ADDS]: [...(await getAdds()), { kw, where: w, ...(w === 'skills' ? {} : { line: text }) }] });
    $('add').hidden = true;
    await analyze();
  };
}

$('analyze').addEventListener('click', () => void analyze());
$('tailor').addEventListener('click', () => void tailor());
$('download').addEventListener('click', download);
$('add-cancel').addEventListener('click', () => { $('add').hidden = true; });
$('again').addEventListener('click', () => { $('result').hidden = true; $('intro').hidden = false; $('done').hidden = true; lastPdf = null; $('tailor').textContent = 'Get tailored resume'; });
$<HTMLInputElement>('file').addEventListener('change', (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) void onFile(f);
});
$('open-app').addEventListener('click', () => void chrome.tabs.create({ url: chrome.runtime.getURL('app.html') }).then(() => window.close()));
void loadResume();
