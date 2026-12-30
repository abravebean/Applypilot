/** The pages that answer a visitor's first questions: About, common questions, What's new and the Chrome extension. */
import { esc } from './shared.ts';
import { WHATS_NEW } from './whats-new.ts';

/**
 * The extension's address in the Chrome Web Store. Paste it here once the current version is live there: the
 * "Add to Chrome" buttons on /extension/ and on job pages appear by themselves. Empty: the page says it isn't ready.
 */
export const STORE_LINK = '';
export const storeLink = (link: string): string => (/^https:\/\/chromewebstore\.google\.com\//.test(link) ? link : '');

export interface HelpContext { /** The site's own address, ending in a slash, or "": the add-on for Claude is made only with one. */ site?: string; base: string; name: string; /** Jobs in the US or remote, and companies, already written out ("340,905"). */ jobs: string; companies: string; maxAgeDays: number; /** The public code's address, or "". */ repo: string; ext: string; /** Jobs in the US or remote that list their pay, written out. */ withPay?: string }
export interface HelpPage { path: string; title: string; description: string; body: string; image?: 'extension' }

/** Questions people ask, in groups. The id is on the answer: a browser opens a folded part by itself when an address points inside it. `a` is HTML and stays under 45 words. */
export const questions = ({ base, maxAgeDays, site }: HelpContext): Array<{ group: string; items: Array<{ id: string; q: string; a: string }> }> => [
  {
    group: 'The basics',
    items: [
      { id: 'free', q: 'Is it really free?', a: 'Yes. No account, no ads and no paid plan.' },
      { id: 'apply', q: 'Do you apply for me?', a: 'No. You apply on the company’s own site. We get your resume, cover letter and answers ready, and you check them.' },
      { id: 'phone', q: 'Does it work on a phone?', a: `Yes. You can also <a href="${base}phone/">make a bookmark</a> that fills job forms on your phone, or <a href="${base}app/">add the site to your home screen</a>.` },
      { id: 'spanish', q: '¿Hay una página en español?', a: `<span lang="es">Sí. <a href="${base}es/">Busca trabajo en español</a>. Casi todos los anuncios están en inglés.</span>` },
      { id: 'money', q: 'How do you make money?', a: 'We don’t. There are no ads and nothing is sold.' },
    ],
  },
  {
    group: 'Your resume',
    items: [
      { id: 'resume', q: 'Who can see my resume?', a: `Only you. It’s read in your browser and saved only there. To remove it, press “Delete my data” on the <a href="${base}resume/">resume page</a>.` },
      { id: 'invent', q: 'Will you make things up on my resume?', a: 'Never. A resume made for a job uses your own lines, word for word. Only you can add something new.' },
      { id: 'score', q: 'What does the match score mean?', a: `How well a job fits your resume, out of 100. It looks at skills, job titles, years and place. It’s a guide, so apply anyway if you like the job. <a href="${base}about/">More on matching</a>` },
      { id: 'no-resume', q: 'What if I don’t have a resume?', a: `<a href="${base}resume/">Start one here</a>. Answer a few questions and download it.` },
    ],
  },
  {
    group: 'The jobs',
    items: [
      { id: 'where', q: 'Where do the jobs come from?', a: 'Companies’ own job boards, and USAJOBS for federal jobs, read every day. Each job links to the official posting. We don’t read LinkedIn or Indeed.' },
      { id: 'real', q: 'Are the jobs real?', a: `They come from companies’ own boards, and we leave out ones with common scam signs. No filter is perfect, so never pay to apply. <a href="${base}about/#scams">How we check</a>` },
      { id: 'beginner', q: 'Can I search without experience or a degree?', a: `Yes. See jobs that say <a href="${base}?noexp=1">no experience required</a> or <a href="${base}?nodegree=1">no degree required</a>.` },
      { id: 'missing', q: 'Why can’t I find a job I saw somewhere else?', a: `We may not read that company’s board yet, or the job is closed or over ${maxAgeDays} days old. <a href="${base}feedback/">Tell us the company</a>.` },
      { id: 'wrong', q: 'A job is closed or wrong. What do I do?', a: 'Open it here and press “Report a wrong job”. We’ll check it.' },
    ],
  },
  {
    group: 'Saved jobs',
    items: [
      { id: 'saved', q: 'Where are my saved jobs kept?', a: `In this browser, on <a href="${base}saved/">My jobs</a>. If you clear this site’s data, they go too, so press “Back up” there now and then.` },
      { id: 'unemployment', q: 'Can I use it for my unemployment job search log?', a: `Yes. Mark jobs as applied, then open “Log for unemployment” at the bottom of <a href="${base}saved/">My jobs</a> and copy the week. Check what your state asks for: some want a contact’s name or phone too.` },
      { id: 'move', q: 'Can I move them to another device?', a: `Yes. On <a href="${base}saved/">My jobs</a>, press “Back up”, then “Restore” on the other device. From a phone, “Send to computer” is quicker.` },
      { id: 'extension', q: 'Is there a Chrome extension?', a: `Yes, for Chrome on a computer. <a href="${base}extension/">See what it does and how to get it</a>.` },
      ...(site ? [{ id: 'claude', q: 'Can I search these jobs in Claude?', a: `Yes, with a free add-on for Claude on a computer. <a href="${base}claude/">See how to add it</a>.` }] : []),
    ],
  },
];

const longDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

function why({ base, name, jobs, companies, repo }: HelpContext): HelpPage {
  return {
    path: '/why/',
    title: `About ${name}`,
    description: `Why ${name} exists, who makes it and what it promises: free, no account, and your resume stays yours.`,
    body: `<article class="wrap narrow prose"><h1>About ${name}</h1>
<p class="lede">A free job search that does the busywork and leaves your data with you.</p>
<h2>Why it exists</h2><p>Looking for work means typing the same answers again and again. Many tools want your personal details first, and some add things to your resume that you never did.</p><p>${name} is meant to help without any of that.</p>
<h2>Who makes it</h2><p>One person, not a company. Your <a href="${base}feedback/">feedback</a> goes straight to them.${repo ? ` The <a href="${esc(repo)}" rel="noopener">code is public</a>, so anyone can check how it works.` : ''}</p>
<h2>What it promises</h2><ul class="ticks"><li>Free. No account and no ads.</li><li>Your resume stays in your browser.</li><li>Nothing made up on your resume.</li><li>You press Submit, never us.</li></ul>
<p>Today it lists <strong>${jobs}</strong> open jobs at <strong>${companies}</strong> companies.</p>
<p class="page-next"><a class="btn solid" href="${base}">Find a job</a><a class="btn ghost" href="${base}about/">How it works</a></p></article>`,
  };
}

/** What people say about job boards, most named first, and what this site does about each. The shares are iHire's, named at the foot of the page. */
function complaints({ base, name, withPay, maxAgeDays }: HelpContext): HelpPage {
  const list: Array<[share: string, complaint: string, answer: string]> = [
    ['61%', 'Won’t apply when no pay is listed', `<a href="${base}?pay=1">See only jobs that list pay</a>${withPay ? `: ${withPay} today` : ''}.`],
    ['58%', 'Apply and never hear back', `We can’t make companies reply. We can show you <a href="${base}?posted=3">jobs from the past 3 days</a> and write your follow-up note.`],
    ['44%', 'Have to pay to see or apply for jobs', 'Free. No paid plan and no ads.'],
    ['43%', 'See the same job on many boards', 'Copies share one row. You can also hide jobs you applied to, under “More filters”.'],
    ['43%', 'Can’t tell if a job is real', `Jobs come from companies’ own job boards. We leave out common scams and jobs over ${maxAgeDays} days old. <a href="${base}about/#scams">How we check</a>`],
    ['41%', 'Quit when applying takes over 10 minutes', `<a href="${base}?short=1">See jobs with short forms</a>.`],
    ['36%', 'Get too many emails', 'We send none. You can search without giving an email.'],
    ['35%', 'Get results that don’t fit', `<a href="${base}resume/">Add your resume</a> and the best matches come first. It stays in your browser.`],
  ];
  return {
    path: '/job-board-complaints/',
    title: `What people hate about job boards · ${name}`,
    description: 'No pay listed, fake jobs, the same job again and again: what job seekers complain about most, and what we do about it.',
    body: `<article class="wrap narrow prose"><h1>What people hate about job boards</h1>
<p class="lede">And what we do about it.</p>
<ol class="gripes">${list.map(([n, q, a]) => `<li><b>${n}</b><div><h2>${q}</h2><p>${a}</p></div></li>`).join('')}</ol>
<p class="page-next"><a class="btn solid" href="${base}">Find a job</a><a class="btn ghost" href="${base}feedback/">What did we miss?</a></p>
<p class="muted small">Shares of 1,054 US job seekers asked by iHire, a job site, in July and August 2026. They could pick more than one answer. <a href="https://www.ihire.com/resourcecenter/employer/pages/the-state-of-online-recruiting-2026" rel="noopener">See the survey</a></p></article>`,
  };
}

function questionsPage(c: HelpContext): HelpPage {
  return {
    path: '/questions/',
    title: `Common questions · ${c.name}`,
    description: `Short answers about ${c.name}: what it costs, who sees your resume, where the jobs come from and how matching works.`,
    body: `<article class="wrap narrow prose"><h1>Common questions</h1><p class="lede">Tap one to see the answer.</p>
${questions(c).map((g) => `<h2>${esc(g.group)}</h2>${g.items.map((i) => `<details class="more"><summary><h3>${esc(i.q)}</h3></summary><p id="${i.id}">${i.a}</p></details>`).join('')}`).join('\n')}
<p class="page-next"><span>Didn’t find it?</span><a class="btn ghost" href="${c.base}feedback/">Ask us</a></p></article>`,
  };
}

function whatsNew({ base, name }: HelpContext): HelpPage {
  return {
    path: '/whats-new/',
    title: `What’s new · ${name}`,
    description: `The latest changes to ${name}, in plain words.`,
    body: `<article class="wrap narrow prose"><h1>What’s new</h1>
${WHATS_NEW.map(({ day, things }) => `<section class="news"><h2><time datetime="${day}">${longDay(day)}</time></h2><ul>${things.map((t) => `<li><strong>${esc(t.title)}</strong><span>${esc(t.text)}</span>${t.link ? `<a href="${esc(base + t.link)}" aria-label="Open: ${esc(t.title)}">Open</a>` : ''}</li>`).join('')}</ul></section>`).join('\n')}
<p class="page-next"><span>Want something else?</span><a class="btn ghost" href="${base}feedback/">Tell us</a></p></article>`,
  };
}

function extension({ base, name, ext }: HelpContext): HelpPage {
  const get = ext
    ? `<p class="page-next"><a class="btn solid" href="${esc(ext)}" rel="noopener" target="_blank">Add to Chrome, free</a></p>
<h2>Set it up</h2><ol class="steps"><li>Press “Add to Chrome” on the store page.</li><li>Press the puzzle piece in Chrome’s toolbar, then the pin next to ${name}.</li><li>Open a job posting, press the ${name} icon and add your resume.</li></ol>`
    : `<div class="soon" id="not-yet"><p><strong>Not ready to download yet.</strong> The button will be right here when it is.</p><p>Until then, use these on the site:</p><p class="page-next"><a class="btn solid" href="${base}lab/">Check my fit for a job</a><a class="btn ghost" href="${base}resume/">Add my resume</a></p></div>`;
  return {
    path: '/extension/',
    image: 'extension',
    title: `${name} for Chrome`,
    description: 'A free Chrome extension that scores a job against your resume and fills in the form for you to check. It never submits.',
    body: `<article class="wrap narrow prose"><h1>${name} for Chrome</h1>
<p class="lede">See how you match any job posting, then fill in the form faster. Free, for Chrome on a computer.</p>
${get}
<h2>What it does</h2><ul class="ticks"><li><strong>Scores the job.</strong> See which keywords your resume has and which are missing.</li><li><strong>Fills the form.</strong> Your details, answers and a resume made for the job.</li><li><strong>Never submits.</strong> You check everything and press Submit.</li></ul>
<figure class="shot"><img src="${base}extension-scan.webp" width="1280" height="800" alt="The extension open beside a made-up job posting: a 74% resume match, the keywords the resume has in green and the missing ones in red." loading="lazy"><figcaption>A made-up job and person.</figcaption></figure>
<h2>Good to know</h2><ul><li>Your resume and answers stay on your computer. <a href="${base}privacy/#extension">Privacy</a></li><li>It doesn’t fill forms on LinkedIn or Indeed.</li><li>Other extensions have similar names. Get this one from this page only.</li><li>On a phone? <a href="${base}phone/">Use the Fill bookmark</a>.</li></ul>
<p><a href="${base}about/#extension">Everything it does</a></p></article>`,
  };
}

function claude({ base, name, site }: HelpContext & { site: string }): HelpPage {
  return {
    path: '/claude/',
    title: `${name} in Claude`,
    description: `A free add-on that lets Claude search ${name}’s open jobs and read any posting for you.`,
    body: `<article class="wrap narrow prose"><h1>${name} in Claude</h1>
<p class="lede">Ask Claude for jobs in plain words. It searches the list here and reads the postings for you. Free.</p>
<p class="page-next"><a class="btn solid" href="${base}applypilot.mcpb" download>Download the add-on</a></p>
<h2>Set it up</h2><ol class="steps"><li>Get the <a href="https://claude.ai/download" rel="noopener">Claude app</a> for your computer. It doesn’t work on phones.</li><li>Download the add-on and open the file.</li><li>Press “Install” in Claude.</li></ol>
<p class="muted small">Nothing opens? In Claude, go to Settings, Extensions, Advanced settings, Install Extension, and pick the file.</p>
<h2>Try asking</h2><ul><li>“Find entry level jobs near Dallas that list pay.”</li><li>“Which remote support jobs were posted this week?”</li><li>“Read the second one. What do they ask for?”</li></ul>
<h2>Good to know</h2><ul class="ticks"><li>We never see your resume or what you ask.</li><li>It can’t apply for you. Claude gives you the company’s own link.</li><li>Claude can make mistakes, so read the posting before you apply.</li></ul>
<details class="more"><summary><h3>Claude Code and other apps</h3></summary><p>With Node 20 or newer, on a Mac or Linux:</p><pre><code>curl -o ~/applypilot-mcp.mjs ${esc(site)}applypilot-mcp.js
claude mcp add applypilot -- node ~/applypilot-mcp.mjs</code></pre><p>Any app that runs local MCP servers can start the same file.</p></details>
<p><a href="${base}privacy/#claude">Privacy</a></p></article>`,
  };
}

export const helpPages = (c: HelpContext): HelpPage[] => [why(c), complaints(c), questionsPage(c), whatsNew(c), extension(c), ...(c.site ? [claude({ ...c, site: c.site })] : [])];
