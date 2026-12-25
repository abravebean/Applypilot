/**
 * Fill on a phone: asks the few details, makes the Fill bookmark in this browser (phone/link.ts), and walks the person
 * through saving it, one short step on screen at a time, ending on a practice form (/phone/try/).
 */
import { esc } from '../shared.ts';
import { bookmarkFor } from '../phone/link.ts';
import { fromResume, missing, phoneData, readPhoneSetup, type PhoneSetup } from '../phone/setup.ts';
import { boot, getAnswers, getPhone, getProfile, getResume, setPhone } from './local.ts';

const { base } = boot();
const root = document.getElementById('phone-root')!;
const resume = getResume();
const start = fromResume(resume?.master.contact, readPhoneSetup(getPhone()));

type Phone = 'iphone' | 'android';
const ua = navigator.userAgent;
/** An iPad says it is a Mac; only its touch screen tells. */
const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
let phone: Phone = /Android/.test(ua) ? 'android' : 'iphone';
/** Chrome, Firefox and Edge on an iPhone, and pages opened inside other apps, save bookmarks elsewhere. */
const notSafari = apple && (/CriOS|FxiOS|EdgiOS|OPT\/|GSA\/|FBAN|FBAV|Instagram|LinkedInApp/.test(ua) || !/Safari\//.test(ua));

const box = (name: keyof PhoneSetup, label: string, type = 'text', more = '') =>
  `<label><span>${label}</span><input name="${name}" type="${type}" value="${esc(String(start[name] ?? ''))}" ${more}></label>`;
const yesNo = (name: 'authorized' | 'sponsorship', q: string) =>
  `<fieldset class="yn"><legend>${q}</legend>${[true, false].map((v) => `<label><input type="radio" name="${name}" value="${v ? 'yes' : 'no'}"${start[name] === v ? ' checked' : ''}> ${v ? 'Yes' : 'No'}</label>`).join('')}</fieldset>`;

/** Everything but the two questions about work is known from the resume or last time: one line instead of six boxes. */
const known = !missing({ ...start, authorized: true, sponsorship: false }).length;
const boxes = `<div class="two">${box('first', 'First name', 'text', 'autocomplete="given-name"')}${box('last', 'Last name', 'text', 'autocomplete="family-name"')}</div>
${box('email', 'Email', 'email', 'autocomplete="email"')}${box('phone', 'Phone', 'tel', 'autocomplete="tel"')}
<div class="two">${box('city', 'City', 'text', 'autocomplete="address-level2"')}${box('state', 'State', 'text', 'maxlength="2" size="3" placeholder="TX" autocapitalize="characters" autocomplete="address-level1"')}</div>`;

const DOTS = '<svg class="ico" viewBox="0 0 24 24" role="img" aria-label="three dots"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
const DOTS_UP = DOTS.replace('class="ico"', 'class="ico up"');
const BOOK = '<svg class="ico line" viewBox="0 0 24 24" role="img" aria-label="open book"><path d="M12 6c-2-1.5-5-2-9-2v14c4 0 7 .5 9 2 2-1.5 5-2 9-2V4c-4 0-7 .5-9 2zm0 0v14"/></svg>';

/** What each step says. The words on iPhone are Safari's own (iOS 26 and 27); older layouts have the open book instead. */
const STEPS: Record<Phone, { save: string; swap: string; use: string }> = {
  iphone: {
    save: `<ol><li>Tap ${DOTS} by the address bar.</li><li>Tap <b>Add Bookmark to</b>.</li><li>Tap <b>Favorites</b>, then <b>Save</b>.</li></ol><p class="small muted">No ${DOTS}? Hold ${BOOK} and tap <b>Add Bookmark</b>.</p>`,
    swap: '<ol><li>Tap the address bar. You’ll see <b>Fill</b>.</li><li>Hold <b>Fill</b>, tap <b>Edit</b>.</li><li>Clear the web address. Paste. Tap <b>Save</b>.</li></ol>',
    use: 'Tap the address bar, then tap <b>Fill</b>.',
  },
  android: {
    save: `<ol><li>Tap ${DOTS_UP} at the top.</li><li>Tap the star.</li></ol>`,
    swap: `<ol><li>Tap ${DOTS_UP}, then <b>Bookmarks</b>.</li><li>Tap ${DOTS_UP} beside <b>Fill</b>, then <b>Edit</b>.</li><li>Clear the URL. Paste. Go back.</li></ol>`,
    use: 'Type <b>Fill</b> in the address bar. Tap the one with a star.',
  },
};

root.innerHTML = `<form id="phone-form" class="phone-form phone-step" novalidate>
${known ? `<details id="phone-known"><summary>${esc(`${start.first} ${start.last}, ${start.city}, ${start.state}`)} <span class="linkish">Change</span></summary>${boxes}</details>` : `${resume ? '' : `<p class="small"><a href="${base}resume/">Add my resume</a> to skip most of this.</p>`}${boxes}`}
${yesNo('authorized', 'Can you legally work in the US?')}${yesNo('sponsorship', 'Will you need visa sponsorship?')}
<button class="btn solid big" type="submit">Next</button>
<p class="small" id="phone-status" role="status"></p></form>
<section id="phone-made" class="phone-step" hidden aria-live="polite"><div id="phone-card"></div>
<div id="phone-by-hand" hidden><label for="phone-code">Copying was blocked. Hold the text, tap Select All, then Copy.</label><textarea id="phone-code" class="phone-code" rows="2" readonly></textarea></div>
</section>`;

const form = root.querySelector<HTMLFormElement>('#phone-form')!;
const status = root.querySelector<HTMLElement>('#phone-status')!;
const made = root.querySelector<HTMLElement>('#phone-made')!;
const card = root.querySelector<HTMLElement>('#phone-card')!;
const byHand = root.querySelector<HTMLElement>('#phone-by-hand')!;
const code = root.querySelector<HTMLTextAreaElement>('#phone-code')!;

/** The step this tab was on: looking for a button in the browser can reload the page. */
const AT = 'ap.phone-step';
const remember = (n: number) => {
  try {
    if (n) sessionStorage.setItem(AT, String(n));
    else sessionStorage.removeItem(AT);
  } catch {
    // Storage is off: a reload starts at the first step again.
  }
};
const wasAt = () => {
  try {
    return Number(sessionStorage.getItem(AT)) || 0;
  } catch {
    return 0;
  }
};

const title = document.title;
const LAST = 4;
/** Step 0 is the details; 1 copy, 2 save, 3 swap the address, 4 try it. */
function show(n: number, note = ''): void {
  remember(n);
  form.hidden = n > 0;
  made.hidden = n === 0;
  byHand.hidden = true;
  // Safari and Chrome offer the page's title as the bookmark's name.
  document.title = n > 0 ? 'Fill' : title;
  if (!n) return;
  const s = STEPS[phone];
  const [head, body, next] = (
    [
      ['Copy your Fill button', notSafari ? '<p class="phone-warn">Open this page in <b>Safari</b> first. It won’t work from here.</p>' : '', '<button class="btn solid big" type="button" id="phone-copy">Copy</button>'],
      ['Bookmark this page', s.save, '<button class="btn solid big" type="button" data-go="3">I saved it</button>'],
      ['Swap its address', s.swap, '<button class="btn solid big" type="button" data-go="4">I pasted it</button>'],
      ['Try it', `<p>Open the form. ${s.use}</p>`, `<a class="btn solid big" href="${base}phone/try/">Open the practice form</a>`],
    ] as const
  )[n - 1]!;
  card.innerHTML = `${note ? `<p class="phone-warn">${note}</p>` : ''}<p class="phone-count">Step ${n} of ${LAST}</p><h2 tabindex="-1">${head}</h2>${body}<div class="phone-go">${next}<button class="linkish" type="button" data-go="${n - 1}">Back</button>${n === 3 ? '<button class="linkish" type="button" id="phone-again">Copy again</button>' : ''}</div>${
    n < LAST ? `<p class="small"><button class="linkish" type="button" id="phone-other">${phone === 'iphone' ? 'I have an Android phone' : 'I have an iPhone'}</button></p>` : ''
  }`;
  card.querySelector<HTMLElement>('h2')!.focus({ preventScroll: true });
  root.scrollIntoView({ block: 'nearest' });
}

function typed(): PhoneSetup {
  const f = new FormData(form);
  const yn = (k: string) => (f.get(k) === 'yes' ? true : f.get(k) === 'no' ? false : null);
  return readPhoneSetup({ first: f.get('first'), last: f.get('last'), email: f.get('email'), phone: f.get('phone'), city: f.get('city'), state: f.get('state'), authorized: yn('authorized'), sponsorship: yn('sponsorship') });
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  void make(1);
});

async function make(step: number, note = '') {
  const s = typed();
  const lacks = missing(s);
  if (lacks.length) {
    const more = root.querySelector<HTMLDetailsElement>('#phone-known');
    if (more && missing({ ...s, authorized: true, sponsorship: false }).length) more.open = true;
    return void (status.textContent = `Still needed: ${lacks.join(', ')}.`);
  }
  status.textContent = 'One moment…';
  try {
    const data = phoneData(s, resume?.master, getAnswers(), getProfile()?.years ?? 0);
    const res = await fetch(`${base}assets/phone-fill.js`);
    if (!res.ok) throw new Error(String(res.status));
    code.value = bookmarkFor(await res.text(), data);
  } catch {
    return void (status.textContent = 'That didn’t work. Check your connection and try again.');
  }
  status.textContent = '';
  setPhone(s);
  show(step, note);
}

async function copy(): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(code.value);
    return true;
  } catch {
    byHand.hidden = false;
    code.focus();
    code.select();
    return false;
  }
}

made.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button');
  if (!b) return;
  if (b.dataset['go']) return show(Number(b.dataset['go']));
  if (b.id === 'phone-copy') {
    void copy().then((ok) => {
      if (ok) return show(2, 'Copied.');
      b.outerHTML = '<button class="btn solid big" type="button" data-go="2">I copied it</button>';
    });
  } else if (b.id === 'phone-again') void copy().then((ok) => ok && (b.textContent = 'Copied'));
  else if (b.id === 'phone-other') {
    phone = phone === 'iphone' ? 'android' : 'iphone';
    show(wasAt() || 1);
  }
});

// Back in the middle of it. Tapping a Fill bookmark whose address was never swapped opens this page again too.
const at = wasAt();
if (at > 0 && at <= LAST && !missing(start).length) void make(at === LAST ? 3 : at, at === LAST ? 'If tapping Fill brought you here, its address isn’t swapped yet.' : '');
else remember(0);
