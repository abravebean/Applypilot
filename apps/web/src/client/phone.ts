/** Fill on a phone: asks the few details, then makes the Fill bookmark in this browser (phone/link.ts) for the person to save. */
import { esc } from '../shared.ts';
import { bookmarkFor } from '../phone/link.ts';
import { fromResume, missing, phoneData, readPhoneSetup, type PhoneSetup } from '../phone/setup.ts';
import { copyFrom } from './copy.ts';
import { boot, getAnswers, getPhone, getProfile, getResume, setPhone } from './local.ts';

const { base } = boot();
const root = document.getElementById('phone-root')!;
const resume = getResume();
const start = fromResume(resume?.master.contact, readPhoneSetup(getPhone()));

const box = (name: keyof PhoneSetup, label: string, type = 'text', more = '') =>
  `<label><span>${label}</span><input name="${name}" type="${type}" value="${esc(String(start[name] ?? ''))}" required ${more}></label>`;
const yesNo = (name: 'authorized' | 'sponsorship', q: string) =>
  `<fieldset class="yn"><legend>${q}</legend>${[true, false].map((v) => `<label><input type="radio" name="${name}" value="${v ? 'yes' : 'no'}" required${start[name] === v ? ' checked' : ''}> ${v ? 'Yes' : 'No'}</label>`).join('')}</fieldset>`;

root.innerHTML = `<form id="phone-form" class="phone-form">
<h2>1. Your details</h2>
${resume ? '' : `<p class="small"><a href="${base}resume/">Add my resume</a> first and most of this fills in by itself.</p>`}
<div class="two">${box('first', 'First name', 'text', 'autocomplete="given-name"')}${box('last', 'Last name', 'text', 'autocomplete="family-name"')}</div>
${box('email', 'Email', 'email', 'autocomplete="email"')}${box('phone', 'Phone', 'tel', 'autocomplete="tel"')}
<div class="two">${box('city', 'City', 'text', 'autocomplete="address-level2"')}${box('state', 'State', 'text', 'maxlength="2" size="3" placeholder="TX" autocapitalize="characters" autocomplete="address-level1"')}</div>
${yesNo('authorized', 'Can you legally work in the US?')}${yesNo('sponsorship', 'Will you need visa sponsorship?')}
<button class="btn solid" type="submit">Make my Fill bookmark</button>
<p class="small" id="phone-status" role="status"></p></form>
<section id="phone-made" hidden>
<h2>2. Save it as a bookmark</h2>
<button class="btn solid" type="button" id="phone-copy"><span data-copy-label>Copy my Fill bookmark</span></button>
<label class="sr" for="phone-code">Your Fill bookmark’s address</label><textarea id="phone-code" class="phone-code" rows="2" readonly></textarea>
<details open><summary>iPhone (Safari)</summary><ol>
<li>Tap <b>Copy my Fill bookmark</b>.</li>
<li>Tap Share, then <b>Add Bookmark</b>. Name it <b>Fill</b>. Save.</li>
<li>Open Bookmarks, tap <b>Edit</b>, tap <b>Fill</b>.</li>
<li>Clear the address, paste, tap <b>Done</b>.</li></ol></details>
<details><summary>Android (Chrome)</summary><ol>
<li>Tap <b>Copy my Fill bookmark</b>.</li>
<li>Tap ⋮, then the star. Tap <b>Edit</b>.</li>
<li>Name it <b>Fill</b>. Clear the address and paste. Go back.</li></ol></details>
<h2>3. Use it</h2>
<p>Open a job’s form. <b>iPhone:</b> open Bookmarks and tap <b>Fill</b>. <b>Android:</b> tap the address bar, type <b>Fill</b>, tap the one with a star.</p>
<p class="small">You check every answer and press Submit yourself. Changed a detail? Make the bookmark again.</p>
</section>`;

const form = root.querySelector<HTMLFormElement>('#phone-form')!;
const status = root.querySelector<HTMLElement>('#phone-status')!;
const made = root.querySelector<HTMLElement>('#phone-made')!;
const code = root.querySelector<HTMLTextAreaElement>('#phone-code')!;

function typed(): PhoneSetup {
  const f = new FormData(form);
  const yn = (k: string) => (f.get(k) === 'yes' ? true : f.get(k) === 'no' ? false : null);
  return readPhoneSetup({ first: f.get('first'), last: f.get('last'), email: f.get('email'), phone: f.get('phone'), city: f.get('city'), state: f.get('state'), authorized: yn('authorized'), sponsorship: yn('sponsorship') });
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  void make();
});
// A detail changed: the bookmark on the page is the old one.
form.addEventListener('input', () => {
  made.hidden = true;
});

async function make() {
  const s = typed();
  const lacks = missing(s);
  if (lacks.length) return void (status.textContent = `Still needed: ${lacks.join(', ')}.`);
  status.textContent = 'Making it…';
  try {
    const data = phoneData(s, resume?.master, getAnswers(), getProfile()?.years ?? 0);
    const res = await fetch(`${base}assets/phone-fill.js`);
    if (!res.ok) throw new Error(String(res.status));
    code.value = bookmarkFor(await res.text(), data);
  } catch {
    return void (status.textContent = 'Couldn’t make it just now. Check your connection and try again.');
  }
  status.textContent = setPhone(s) ? '' : 'Made. (This browser isn’t letting the site save your details for next time.)';
  made.hidden = false;
  made.scrollIntoView({ block: 'start' });
  made.querySelector<HTMLElement>('#phone-copy')!.focus({ preventScroll: true });
}

root.querySelector<HTMLButtonElement>('#phone-copy')!.addEventListener('click', (e) => {
  const b = e.currentTarget as HTMLButtonElement;
  void copyFrom(b, code.value, () => {
    code.focus();
    code.select();
  });
});
