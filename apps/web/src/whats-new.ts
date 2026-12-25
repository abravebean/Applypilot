/**
 * What the "What's new" page lists, newest day first. Add a line here when a change is one a visitor would notice:
 * under 20 words, said the way a visitor would, and only once it works on the site.
 */
export interface NewThing { title: string; text: string; /** Where to try it, from the site's root ("resume/", "?noexp=1"). */ link?: string }
export const WHATS_NEW: Array<{ day: string; things: NewThing[] }> = [
  {
    day: '2026-12-25',
    things: [
      { title: 'Citizenship and clearance, once', text: 'Say your US status and whether you hold a security clearance in the extension’s setup, and Fill answers it on forms that ask, lists of clearance levels too.' },
      { title: 'Fill answers more forms right', text: 'Fill now ticks how you heard about a job, and leaves trick questions about agreements or moving to you.' },
      { title: 'Paid jobs that went missing', text: 'About 700 paid jobs were left out for words like “unpaid lunch” or “unpaid invoices”. They now show.' },
      { title: 'No false warnings', text: 'A job that needs no experience no longer carries a spam warning just for saying so.' },
      { title: 'Fewer dead ends', text: 'About 600 posts that only collect resumes, or only take a college’s own students, no longer show.' },
      { title: 'Fewer copies', text: 'When a job site copies an employer’s post, you now see only the employer’s own.' },
      { title: 'What a job really asks', text: 'Job pages now show requirements that employers put under unusual headings, and background or drug checks.' },
      { title: 'Skills that make sense', text: 'Jobs no longer list skills they never asked for, like hospital software at a shop with an “EPIC experience”.' },
      { title: 'Degree and years, read right', text: 'Jobs that take a bachelor’s degree no longer show as asking for a master’s, and driving years aren’t work years.' },
      { title: 'Apply links that work', text: 'Some companies’ Apply links led nowhere. We now test them each week and take you to the form that opens.' },
      { title: 'One name per town', text: '“Saint Louis”, “St Louis” and “St. Louis” now show as one town, like hundreds of others.' },
      { title: 'More jobs near you', text: 'Jobs in townships, on bases and in misspelled towns now show up when you search near a city.' },
      { title: 'Names print right', text: 'Letters like Ł and Đ no longer turn into question marks on your resume PDF.' },
      { title: 'Notes save as you type', text: 'On My jobs, a note is kept even if you close the page.', link: 'saved/' },
      { title: 'Older iPhones work', text: 'Search, resume, job pages and My jobs now work from iOS 15.4. PDF resumes open there too.' },
      { title: 'Better cover letters', text: 'The apply kit’s letter now says who you are and what you did, in full sentences.' },
      { title: 'New filters', text: 'No degree needed, will train, nights, weekends, hiring right away, 5 minutes to apply.', link: '?nodegree=1&train=1' },
      { title: 'Remote from your state', text: 'Pick your state to see only remote jobs you can do from there.', link: '?workplace=remote' },
      { title: 'Hide a company', text: 'Never see a company again: hide it under “More filters” or on its page.', link: 'companies/' },
      { title: 'Is this pay fair?', text: 'A job’s page says if it pays less or more than similar jobs, when enough companies list theirs.' },
      { title: 'Job words explained', text: 'Tap a dotted word on a job’s page, like PRN or non-exempt, to see what it means.' },
      { title: 'Message a recruiter', text: 'A short note with a line from your resume, ready to copy. You send it.' },
      { title: 'New graduates', text: 'Jobs that say they want new grads.', link: 'new-grads/' },
      { title: 'Jobs for teens', text: 'Jobs that say they hire under 18, with the age.', link: 'teens/' },
      { title: 'Change careers', text: 'Pick the work you’ve done and see other jobs that count it.', link: 'career-change/' },
      { title: 'Quicker searches', text: 'The newest matches show at once, and the page no longer freezes while older ones load.' },
      { title: 'Faster on phones', text: 'The site opens with the newest jobs. Older ones load when you search.' },
      { title: 'Add to your home screen', text: 'Open ApplyPilot like an app. Nothing to download.', link: 'app/' },
      { title: 'Popular searches', text: 'Warehouse, remote, nursing, night shift and more, one tap each.', link: 'jobs/' },
      { title: 'My 5 best jobs today', text: 'Good matches picked for you, and others tomorrow.', link: '#five' },
      { title: 'Swipe yes or no', text: 'Go through jobs one at a time. Yes saves, No hides, and Undo takes it back.', link: '#swipe' },
      { title: 'Dark mode', text: 'Follows your device. Change it with the moon at the top.' },
      { title: 'Easier start', text: 'One tap for remote, entry level or near you, and three steps to begin.' },
      { title: 'Browse jobs', text: 'Every field, city and state on one page.', link: 'browse/' },
      { title: 'Common questions', text: 'Short answers about cost, privacy, matches and more.', link: 'questions/' },
      { title: 'About ApplyPilot', text: 'Why it exists and what it promises.', link: 'why/' },
      { title: 'More kinds of work', text: 'We now read some employers’ own careers sites too.', link: 'companies/' },
    ],
  },
  {
    day: '2026-12-24',
    things: [
      { title: 'Fill forms on your phone', text: 'Make a bookmark that fills a job form when you tap it. You check and submit.', link: 'phone/' },
      { title: 'More than one resume', text: 'Keep up to five and switch between them.', link: 'resume/' },
      { title: 'Apply kit', text: 'A resume for the job, a cover letter and your saved answers, ready to copy.' },
      { title: 'Time to apply', text: 'See about how long a job’s form takes, and sort by the quickest.', link: '?sort=fast' },
      { title: 'New since your last visit', text: 'A box above the list shows the jobs added since you were here.' },
      { title: 'Report a wrong job', text: 'Closed, wrong pay or a scam? Tell us from the job’s page.' },
      { title: 'Company pages', text: 'What a company does, its usual pay and similar companies.', link: 'companies/' },
    ],
  },
  {
    day: '2026-12-23',
    things: [
      { title: 'En español', text: 'Search in Spanish, with a page to start from.', link: 'es/' },
      { title: 'Jobs near you', text: 'Pick a city and see jobs within 25 miles.' },
      { title: 'No experience required', text: 'Show only jobs that say you can start without it.', link: '?noexp=1' },
      { title: 'What similar jobs pay', text: 'A job’s page shows it when enough companies state their pay.' },
    ],
  },
  {
    day: '2026-12-21',
    things: [{ title: 'Jobs by state', text: 'Every state has its own page and count.', link: 'states/' }],
  },
];
