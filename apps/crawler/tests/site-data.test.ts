import { describe, expect, it } from 'vitest';
import { employerSite } from '../src/employer-sites.ts';
import { parseSiteJob } from '../src/sources/index.ts';

const TODAY = '2026-12-25';
const walmart = employerSite('careers.walmart.com')!;
const disney = employerSite('www.disneycareers.com')!;

const page = (more: object = {}) => {
  const job = {
    title: '(USA) Front End Coach',
    brand: 'Walmart',
    description: 'Leads teams.',
    jobPostingDescription: '<h2><span>What you&#39;ll do...</span></h2><p>Leads teams at Walmart and Sam&#39;s Club.</p>',
    minimumQualification: ['2 years of college', '1 year of retail experience'],
    preferredQualification: null,
    jobPostingStartDate: '2026-12-21T00:00:00.000+00:00',
    recruitingStartDate: '2019-11-13T00:00:00.000+00:00',
    requisitionStatus: { id: 'OPEN' },
    employmentTypes: [{ value: 'Full time' }],
    payFrequency: 'Annual',
    payRange: [{ min: '65000.00', max: '100000.00' }],
    primaryLocation: { city: 'SHERMAN', stateCode: 'TX', country: 'United States' },
    additionalLocations: null,
    ...more,
  };
  return `<script id=__NEXT_DATA__ type="application/json">${JSON.stringify({ props: { pageProps: { jobDetails: job } } })}</script>`;
};

describe('careers sites whose pages keep a job’s facts in a form of their own', () => {
  it('reads a Walmart job', () => {
    const job = parseSiteJob(page(), walmart, TODAY)!;
    expect(job).toMatchObject({ title: 'Front End Coach', locations: ['SHERMAN, TX, United States'], postedAt: '2026-12-21', workType: 'full time' });
    expect(job.description).toContain('Compensation: $65,000 - $100,000 per year');
    expect(job.description).toMatch(/What you'll do[\s\S]*Minimum Qualifications[\s\S]*2 years of college/);
  });

  it('takes the shop from the page, not from the first name in the text', () => {
    expect(parseSiteJob(page(), walmart, TODAY)!.company).toBeUndefined();
    expect(parseSiteJob(page({ brand: "Sam's Club" }), walmart, TODAY)!.company).toBe("Sam's Club");
  });

  it('leaves the shop’s own codes out', () => {
    const title = (t: string) => parseSiteJob(page({ title: t }), walmart, TODAY)?.title;
    expect(title("Personal Shopper - Sam's")).toBe('Personal Shopper');
    expect(title('Optical Associate, Non-Certified – Sam’s Club')).toBe('Optical Associate, Non-Certified');
    expect(title('Area Manager - Floor | (USA) Supply Chain 0123 Operations PM')).toBe('Area Manager - Floor');
    expect(title('(PRI) Cashier')).toBe('Cashier');
    expect(title("Independent Optometrist - Sam's Club")).toBeUndefined();
    expect(parseSiteJob(page({ jobPostingDescription: '<p>Thrive and performx000B</p><p>ㅤ</p>' }), walmart, TODAY)!.description).not.toMatch(/x000B|ㅤ/);
  });

  it('says what the job asks for once', () => {
    const text = parseSiteJob(page({ jobPostingDescription: '<p>Leads teams.</p><h3>Minimum Qualifications...</h3><p>2 years of college</p>' }), walmart, TODAY)!.description;
    expect(text.match(/2 years of college/g)).toHaveLength(1);
  });

  it('lists no closed job, no broken page and no room to rent', () => {
    expect(parseSiteJob(page({ requisitionStatus: { id: 'CLOSED' } }), walmart, TODAY)).toBeNull();
    expect(parseSiteJob('<script id=__NEXT_DATA__ type="application/json">{"props":</script>', walmart, TODAY)).toBeNull();
    expect(parseSiteJob('<script id=__NEXT_DATA__ type="application/json">{"props":{"pageProps":{"model":{}}}}</script>', walmart, TODAY)).toBeNull();
    expect(parseSiteJob(page({ jobPostingDescription: '<p>You understand that you are not applying for a position of employment with us.</p>' }), walmart, TODAY)).toBeNull();
  });

  it('reads a Disney job and all its places', () => {
    const html = (day: string) => `<div class="job-description" id="job-details-1" data-tm-job-name="Costume Maker &amp; Fitter" data-tm-job-location="Santa Monica, California, United States / New York, New York, United States" data-tm-job-date-posted='${day}'><h1>x</h1></div>
      <div class="ats-description"><div class="ats-description__content"><div><p>Make costumes.</p></div><p>Know how to sew.</p></div></div><div>Footer</div>`;
    const job = parseSiteJob(html('12/3/2026'), disney, TODAY)!;
    expect(job).toMatchObject({ title: 'Costume Maker & Fitter', postedAt: '2026-12-03', locations: ['Santa Monica, CA, United States', 'New York, NY, United States'] });
    expect(job.description).toMatch(/^Make costumes\.\s+Know how to sew\.$/);
    expect(parseSiteJob(html(''), disney, TODAY)).toBeNull();
    expect(parseSiteJob('<h1>Page not found</h1>', disney, TODAY)).toBeNull();
  });
});
