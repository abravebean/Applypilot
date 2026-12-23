/**
 * On a job page of the ApplyPilot website. It tells the page the extension is here (one attribute, so the page
 * can show its "Fill with extension" button), and when that button is pressed it passes the job's id to the
 * extension, which opens the company's form. Nothing about the person is ever given to the page: it gets only
 * a status line. The site's id rule is repeated here so this script stays tiny (tests keep the two in step).
 */
export const SITE_JOB_ID = /^[0-9a-z]{6,20}$/;

type Reply = { ok: boolean; message?: string; from?: 'page' | 'popup' } | undefined;
const OPENED = {
  page: 'Opened the company’s form in a new tab. Press “Fill with ApplyPilot” there, check every answer, then submit it yourself.',
  popup: 'Opened the company’s page in a new tab. Press Apply there if you see it, then click the ApplyPilot icon in Chrome’s toolbar and press “Fill this form”. Check every answer, then submit it yourself.',
};

function start(): void {
  document.documentElement.dataset['applypilotExtension'] = '1';
  document.dispatchEvent(new Event('applypilot-extension'));
  document.addEventListener('click', (e) => {
    const b = (e.target as Element | null)?.closest?.<HTMLButtonElement>('button[data-applypilot-fill]');
    if (!b) return;
    e.preventDefault();
    const id = b.dataset['applypilotFill'] ?? '';
    const status = document.querySelector('[data-applypilot-status]');
    const say = (t: string) => {
      if (status) status.textContent = t;
    };
    if (!SITE_JOB_ID.test(id) || b.disabled) return;
    b.disabled = true;
    say('Opening the company’s form…');
    (chrome.runtime.sendMessage({ type: 'ap-site-fill', id }) as Promise<Reply>)
      .then(
        (r) => say(r?.ok ? OPENED[r.from ?? 'page'] : (r?.message ?? 'Something went wrong. Try again.')),
        () => say('ApplyPilot was just updated. Refresh this page and try again.'),
      )
      .finally(() => {
        b.disabled = false;
      });
  });
}

if (typeof document !== 'undefined') start(); // tests import the id rule without a page
