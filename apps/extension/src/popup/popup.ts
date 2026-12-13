import { pdfLines } from '@applypilot/core/onboard/parse-resume.ts';
import { readPostingText, scan } from '../scan.ts';

/** Toolbar popup: upload a resume once, open any job posting, press Analyze. Everything runs on this computer. */
const KEY = 'scanResume';
interface ScanResume { name: string; text: string }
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
    const text = isPdf ? (await pdfLines(bytes)).map((l) => l.text).join('\n') : new TextDecoder().decode(bytes);
    if (text.trim().length < 100) throw new Error("Couldn't read text from that file. Try another PDF.");
    await chrome.storage.local.set({ [KEY]: { name: file.name, text } satisfies ScanResume });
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
    $('intro').hidden = true;
    $('result').hidden = false;
  } catch (e) {
    say(e instanceof Error && !/Cannot access|chrome:\/\//.test(e.message) ? e.message : "This page can't be scanned. Open a job posting.");
  } finally {
    btn.disabled = false;
  }
}

$('analyze').addEventListener('click', () => void analyze());
$('again').addEventListener('click', () => { $('result').hidden = true; $('intro').hidden = false; });
$<HTMLInputElement>('file').addEventListener('change', (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) void onFile(f);
});
$('open-app').addEventListener('click', () => void chrome.tabs.create({ url: chrome.runtime.getURL('app.html') }).then(() => window.close()));
void loadResume();
