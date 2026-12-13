import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { parseResume, pdfLines, textLines } from '@applypilot/core/onboard/parse-resume.ts';
import { tailorConfig } from '@applypilot/core/onboard/setup.ts';
import { tailorForJob, type TailorConfig } from '@applypilot/core/tailoring/fit.ts';
import { getConfig } from '../profile.ts';
import { renderResumePdf, resumeFileName } from '../resume-pdf.ts';
import { readPostingText, scan } from '../scan.ts';
import { chromeKV } from '../store.ts';

/** Toolbar popup: upload a resume once, open any job posting, press Analyze. Everything runs on this computer. */
const KEY = 'scanResume';
interface ScanResume { name: string; text: string; master?: MasterResume }
let lastJob: { title: string; text: string } | null = null;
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
    await chrome.storage.local.set({ [KEY]: { name: file.name, text, master: parseResume(lines).master } satisfies ScanResume });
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
    const r = scan(resume.text, job, tab.title ?? '');
    if (!r.matched.length && !r.missing.length) throw new Error("Couldn't find keywords on this page.");
    $('score').textContent = String(r.score);
    $('bar').style.width = `${r.score}%`;
    list('matched', r.matched);
    list('missing', r.missing);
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
    let config: TailorConfig;
    const full = await getConfig(chromeKV);
    if (full) config = full;
    else {
      const master = resume.master ?? parseResume(textLines(resume.text)).master;
      try {
        config = tailorConfig(master, master.experience.map((e) => e.title));
      } catch {
        throw new Error("Couldn't read your resume's sections. Set it up once in the full extension.");
      }
    }
    const fit = await tailorForJob(config, { title: lastJob.title, descriptionText: lastJob.text }, renderResumePdf);
    if (!fit.ok || !fit.pdf) throw new Error(`Couldn't build a one-page resume: ${fit.violations.map((v) => v.detail).join('; ')}`);
    const url = URL.createObjectURL(new Blob([fit.pdf as BlobPart], { type: 'application/pdf' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: resumeFileName(config.master.contact.name || 'Tailored') });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    say('Downloaded. Every line is from your resume.');
  } catch (e) {
    say(e instanceof Error ? e.message : String(e));
  } finally {
    btn.disabled = false;
    btn.textContent = 'Get tailored resume';
  }
}

$('analyze').addEventListener('click', () => void analyze());
$('tailor').addEventListener('click', () => void tailor());
$('again').addEventListener('click', () => { $('result').hidden = true; $('intro').hidden = false; });
$<HTMLInputElement>('file').addEventListener('change', (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) void onFile(f);
});
$('open-app').addEventListener('click', () => void chrome.tabs.create({ url: chrome.runtime.getURL('app.html') }).then(() => window.close()));
void loadResume();
