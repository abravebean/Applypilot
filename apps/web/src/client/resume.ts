import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { parseResume, pdfLines, textLines } from '@applypilot/core/onboard/parse-resume.ts';
import { profileFromDraft, type MatchProfile } from '../match.ts';
import { esc } from '../shared.ts';
import { boot, deleteEverything, getProfile, saveProfile } from './local.ts';

const { base } = boot();
const root = document.getElementById('resume-root')!;
const MAX_BYTES = 10 * 1024 * 1024;

function pickView(error = '') {
  root.innerHTML = `
<div class="card drop">
<label class="file"><input type="file" id="pdf" accept="application/pdf,.pdf"><span class="btn solid">Choose resume PDF</span></label>
<p class="muted small">Read in this browser, then forgotten. Only the job titles, skills, years and places you confirm next are kept here.</p>
<details><summary>No PDF? Paste your resume as text</summary><label class="sr" for="paste">Resume text</label><textarea id="paste" rows="10" placeholder="Paste your resume here"></textarea><button class="btn ghost" type="button" id="use-text">Use this text</button></details>
${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
</div>`;
  root.querySelector<HTMLInputElement>('#pdf')!.addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (file.size > MAX_BYTES) return pickView('That file is over 10 MB. A resume PDF is usually well under 1 MB.');
    root.innerHTML = '<p class="muted" role="status">Reading your resume…</p>';
    try {
      const lines = await pdfLines(new Uint8Array(await file.arrayBuffer()));
      if (lines.length < 3) return pickView('No text found in that PDF (it may be a scanned image). Paste your resume as text instead.');
      reviewView(profileFromDraft(parseResume(lines)));
    } catch {
      pickView('That PDF couldn’t be read. Try another file or paste the text.');
    }
  });
  root.querySelector('#use-text')!.addEventListener('click', () => {
    const text = root.querySelector<HTMLTextAreaElement>('#paste')!.value;
    if (text.trim().length < 40) return pickView('Paste the whole resume: job titles, dates and skills.');
    reviewView(profileFromDraft(parseResume(textLines(text))));
  });
}

function reviewView(p: MatchProfile, saved = false) {
  let skills = [...p.skills];
  root.innerHTML = `
${saved ? `<p class="ok" role="status">Saved in this browser. <a href="${base}?sort=rel">See your matches →</a></p>` : '<p class="lede">Check what was found. Fix anything that’s wrong, then save.</p>'}
<form class="card review" id="review">
<label>Job titles you’ve held or want <span class="muted small">(one per line)</span><textarea name="titles" rows="4" required>${esc(p.titles.join('\n'))}</textarea></label>
<fieldset><legend>Skills on your resume</legend><div class="tags" id="skills"></div>
<div class="add"><label class="sr" for="add-skill">Add a skill</label><input id="add-skill" placeholder="Add a skill you have"><button class="btn ghost" type="button" id="add">Add</button></div></fieldset>
<label>Years of experience<input type="number" name="years" min="0" max="60" step="0.5" value="${p.years}"></label>
<label>States you’d work in <span class="muted small">(two-letter codes, comma-separated; leave empty for anywhere)</span><input name="states" value="${esc(p.states.join(', '))}" placeholder="TX, CO"></label>
<label class="check"><input type="checkbox" name="remote" ${p.remoteOk ? 'checked' : ''}> Remote jobs are fine</label>
<div class="row-actions"><button class="btn solid" type="submit">Save and see matches</button><button class="btn ghost" type="button" id="replace">Use a different resume</button></div>
</form>
<section class="card danger"><h2>Your data</h2><p class="small">Everything above is stored only in this browser. Deleting it also clears your saved and applied jobs.</p><button class="btn ghost" type="button" id="delete">Delete my data</button></section>`;
  const tags = root.querySelector('#skills')!;
  const drawSkills = () => {
    tags.innerHTML = skills.length
      ? skills.map((s) => `<button type="button" class="tag removable" data-s="${esc(s)}" aria-label="Remove ${esc(s)}">${esc(s)} ×</button>`).join(' ')
      : '<p class="muted small">No skills found. Add the ones you have.</p>';
  };
  drawSkills();
  tags.addEventListener('click', (e) => {
    const s = (e.target as HTMLElement).closest<HTMLElement>('[data-s]')?.dataset.s;
    if (s) {
      skills = skills.filter((x) => x !== s);
      drawSkills();
    }
  });
  const addInput = root.querySelector<HTMLInputElement>('#add-skill')!;
  const add = () => {
    const v = addInput.value.trim().toLowerCase();
    if (v && !skills.includes(v)) skills = [...skills, v].sort();
    addInput.value = '';
    drawSkills();
  };
  root.querySelector('#add')!.addEventListener('click', add);
  addInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  });
  root.querySelector('#replace')!.addEventListener('click', () => pickView());
  root.querySelector('#delete')!.addEventListener('click', () => {
    if (!confirm('Delete your resume profile and saved jobs from this browser?')) return;
    deleteEverything();
    root.innerHTML = `<p class="ok" role="status">Deleted. Nothing from your resume is stored here any more.</p>`;
    setTimeout(() => pickView(), 1500);
  });
  root.querySelector<HTMLFormElement>('#review')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const states = String(fd.get('states') ?? '')
      .toUpperCase()
      .split(/[^A-Z]+/)
      .filter((s) => s in STATE_NAMES);
    const next: MatchProfile = {
      v: 1,
      titles: String(fd.get('titles') ?? '').split('\n').map((t) => t.trim()).filter(Boolean).slice(0, 10),
      // Skills the person removed are dropped; skills they typed are kept as their own words.
      skillItems: [...new Set([...p.skillItems.filter((i) => skills.includes(i.toLowerCase()) || skills.some((s) => i.toLowerCase().includes(s))), ...skills.filter((s) => !p.skills.includes(s))])],
      skills,
      years: Math.max(0, Math.min(60, Number(fd.get('years')) || 0)),
      states: [...new Set(states)],
      remoteOk: fd.get('remote') === 'on',
    };
    if (!saveProfile(next)) {
      alert('This browser isn’t letting the site save anything (private window or storage turned off).');
      return;
    }
    reviewView(next, true);
  });
}

const existing = getProfile();
if (existing) reviewView(existing);
else pickView();
