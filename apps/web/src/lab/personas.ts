/**
 * Fictional people for the lab. Nothing here is a real person: names, employers, emails (example.com) and
 * phone numbers (555-01xx) are invented so anyone can watch the agents work without a resume of their own.
 */
import type { PersonSetup } from '@applypilot/core/onboard/setup.ts';
import type { MasterResume } from '@applypilot/core/config/schema.ts';

export interface Persona {
  id: string;
  label: string;
  /** One line shown in the picker. */
  blurb: string;
  setup: PersonSetup;
}

const b = (id: string, text: string) => ({ id, text });
/** 555-0100 to 555-0199 are reserved for fiction. */
const PHONE_SUFFIX: Record<string, number> = { swe: 1, data: 2, rn: 3 };

function person(id: string, label: string, blurb: string, first: string, last: string, city: string, state: string, years: number, titles: string[], master: Omit<MasterResume, 'contact' | 'certifications'> & { certifications?: string[] }): Persona {
  const email = `${first}.${last}@example.com`.toLowerCase();
  const phone = `(555) 555-01${String(10 + PHONE_SUFFIX[id]!).padStart(2, '0')}`;
  return {
    id,
    label,
    blurb,
    setup: {
      id,
      managedBy: null,
      contact: { firstName: first, lastName: last, email, phone },
      location: { city, state },
      experienceYears: years,
      master: { contact: { name: `${first} ${last}`, location: `${city}, ${state}`, phone, email }, certifications: [], ...master },
      targets: { titles, nearbyCities: [], remoteUs: true, industries: [], qaPreset: false },
      answers: {
        authorizedToWorkInUs: true,
        requiresSponsorship: false,
        salaryUsd: null,
        noticeWeeks: 2,
        willingToRelocate: false,
        arrangements: ['remote', 'hybrid', 'onsite'],
        over18: true,
        backgroundCheckOk: true,
        consentDataProcessing: true,
      },
      authorization: null,
    },
  };
}

export const PERSONAS: Persona[] = [
  person('swe', 'Maya Ortiz · Software engineer', 'Full-stack TypeScript, 6 years', 'Maya', 'Ortiz', 'Austin', 'TX', 6, ['Software Engineer', 'Full Stack Engineer', 'Backend Engineer'], {
    summaries: [
      { id: 's1', approved: true, text: 'Software engineer with 6 years building TypeScript, React and Node.js products used by millions, with a focus on reliable APIs, fast front ends and clear data models.' },
      { id: 's2', approved: true, text: 'Full-stack engineer shipping TypeScript, React and PostgreSQL products.' },
    ],
    skills: [
      { category: 'Languages', items: ['TypeScript', 'JavaScript', 'Python', 'SQL', 'Go'] },
      { category: 'Frameworks', items: ['React', 'Node.js', 'Next.js', 'GraphQL'] },
      { category: 'Infrastructure', items: ['AWS', 'Docker', 'Kubernetes', 'PostgreSQL', 'Redis', 'Terraform', 'CI/CD'] },
    ],
    experience: [
      { id: 'brightloop', title: 'Senior Software Engineer', company: 'Brightloop Labs', location: 'Austin, TX', start: '2023-03', end: 'present', bullets: [
        b('b1', 'Led the rebuild of the checkout API in TypeScript and Node.js, cutting p95 latency from 820 ms to 140 ms for 3M monthly users.'),
        b('b2', 'Designed a PostgreSQL event schema and Redis cache that removed 70% of read load from the primary database.'),
        b('b3', 'Built a React design system of 40 components adopted by 5 product teams, halving new-screen build time.'),
        b('b4', 'Moved 30 services to Kubernetes on AWS with Terraform, reducing monthly infrastructure cost by 22%.'),
        b('b5', 'Mentored 4 engineers and ran the weekly architecture review for a 25-person org.'),
        b('b6', 'Added contract tests and canary deploys to CI/CD, lowering failed releases from 9% to 1.5%.'),
      ] },
      { id: 'parcelwise', title: 'Software Engineer', company: 'Parcelwise', location: 'Remote', start: '2021-06', end: '2023-02', bullets: [
        b('b1', 'Shipped a GraphQL gateway in Node.js that unified 6 REST services for web and mobile clients.'),
        b('b2', 'Wrote Python data pipelines that reconciled 2M shipments a day against carrier invoices.'),
        b('b3', 'Built real-time tracking pages in React and Next.js with server rendering, raising conversion by 11%.'),
        b('b4', 'Containerized the monolith with Docker and introduced trunk-based development.'),
        b('b5', 'Ran the on-call rotation for 8 services and led a blameless review after every outage.'),
      ] },
      { id: 'tidewater', title: 'Junior Developer', company: 'Tidewater Digital', location: 'Austin, TX', start: '2020-09', end: '2021-05', bullets: [
        b('b1', 'Built client websites in JavaScript and maintained a Go microservice for image resizing.'),
        b('b2', 'Wrote SQL reports for account managers and automated their weekly exports.'),
      ] },
    ],
    projects: [{ id: 'openlint', name: 'openlint (open source)', bullets: [b('b1', 'Maintainer of a TypeScript lint plugin with 1,200 GitHub stars and 40 contributors.')] }],
    education: [{ line: 'B.S. Computer Science, University of Texas at Austin, 2020' }],
  }),
  person('data', 'Sam Okafor · Data analyst', 'SQL, Python, dashboards, 4 years', 'Sam', 'Okafor', 'Chicago', 'IL', 4, ['Data Analyst', 'Business Intelligence Analyst', 'Analytics Engineer'], {
    summaries: [
      { id: 's1', approved: true, text: 'Data analyst with 4 years turning messy operational data into SQL models, Tableau dashboards and experiments that leaders use every week.' },
      { id: 's2', approved: true, text: 'Data analyst skilled in SQL, Python and Tableau.' },
    ],
    skills: [
      { category: 'Analysis', items: ['SQL', 'Python', 'pandas', 'Excel', 'A/B testing', 'Statistics'] },
      { category: 'Tools', items: ['Tableau', 'Power BI', 'dbt', 'Snowflake', 'Looker', 'Airflow'] },
    ],
    experience: [
      { id: 'harborline', title: 'Data Analyst', company: 'Harborline Logistics', location: 'Chicago, IL', start: '2023-08', end: 'present', bullets: [
        b('b1', 'Built 14 Tableau dashboards on Snowflake that replaced a weekly 20-hour manual report for operations leaders.'),
        b('b2', 'Modeled delivery data in dbt with tests and documentation, cutting analyst query time by 60%.'),
        b('b3', 'Designed and analyzed A/B tests of route pricing that lifted gross margin by 3.1 points.'),
        b('b4', 'Wrote Python and pandas scripts that flag late shipments a day early with 87% precision.'),
        b('b5', 'Trained 30 managers on self-serve analytics in Looker.'),
      ] },
      { id: 'greenmark', title: 'Business Analyst', company: 'Greenmark Retail', location: 'Chicago, IL', start: '2022-01', end: '2023-07', bullets: [
        b('b1', 'Owned the SQL behind monthly sales reporting for 120 stores.'),
        b('b2', 'Built Power BI and Excel models that sized inventory for seasonal launches.'),
        b('b3', 'Scheduled Airflow jobs to refresh store metrics every morning.'),
      ] },
    ],
    projects: [],
    education: [{ line: 'B.A. Economics, University of Illinois Chicago, 2021' }],
  }),
  person('rn', 'Priya Nandakumar · Registered nurse', 'ICU RN, 6 years', 'Priya', 'Nandakumar', 'Dallas', 'TX', 6, ['Registered Nurse', 'ICU Nurse', 'Critical Care Nurse'], {
    summaries: [
      { id: 's1', approved: true, text: 'Registered nurse with 5 years in adult ICU care, trusted with ventilated and post-surgical patients, precise Epic charting and calm rapid-response work.' },
      { id: 's2', approved: true, text: 'ICU registered nurse with 5 years of critical care.' },
    ],
    skills: [
      { category: 'Clinical', items: ['Critical care', 'Ventilator management', 'Telemetry', 'IV therapy', 'Patient education'] },
      { category: 'Systems', items: ['Epic', 'Cerner'] },
    ],
    certifications: ['RN license (Texas)', 'BLS', 'ACLS', 'CCRN'],
    experience: [
      { id: 'lonestar', title: 'ICU Registered Nurse', company: 'Lone Star Medical Center', location: 'Dallas, TX', start: '2021-04', end: 'present', bullets: [
        b('b1', 'Care for 2 critically ill adults per shift in a 32-bed ICU, including ventilated and post-cardiac-surgery patients.'),
        b('b2', 'Charge nurse on 40 night shifts, coordinating 9 nurses and bed flow with the emergency department.'),
        b('b3', 'Member of the rapid response team, responding to an average of 6 calls a month.'),
        b('b4', 'Precepted 7 new graduate nurses through ICU orientation.'),
        b('b5', 'Led a sepsis bundle audit in Epic that raised on-time antibiotic starts from 71% to 92%.'),
      ] },
      { id: 'mercy', title: 'Registered Nurse - Telemetry', company: 'Mercy Plains Hospital', location: 'Plano, TX', start: '2020-06', end: '2021-03', bullets: [
        b('b1', 'Monitored telemetry for 5 cardiac patients per shift and escalated rhythm changes.'),
        b('b2', 'Taught discharge medication plans to patients and families, lowering 30-day readmissions on the unit.'),
      ] },
    ],
    projects: [],
    education: [{ line: 'B.S. Nursing, Texas Woman’s University, 2020' }],
  }),
];

export const personaById = (id: string) => PERSONAS.find((p) => p.id === id) ?? PERSONAS[0]!;

/** Sample postings (fictional companies) so the lab works with no network at all. */
export const SAMPLE_JOBS: Array<{ id: string; persona: string; title: string; company: string; description: string; workplace: 'remote' | 'hybrid' | 'onsite'; location: string }> = [
  {
    id: 'sample-swe', persona: 'swe', title: 'Senior Full Stack Engineer', company: 'Northwind Robotics', workplace: 'remote', location: 'Remote (US)',
    description: `About the role
You'll own customer-facing features end to end, from the React front end to the Node.js services behind it.
What you'll do:
- Build product features in TypeScript, React and Node.js
- Design APIs and PostgreSQL schemas that scale to millions of users
- Improve CI/CD, observability and release safety
- Mentor engineers and lead design reviews
Requirements:
- 5+ years of professional software engineering experience
- Strong TypeScript and React
- Experience with AWS and Docker
- SQL and PostgreSQL
- Experience running an on-call rotation and outage reviews
- Kafka or another event streaming platform
Nice to have:
- Kubernetes and Terraform
- GraphQL
- Rust
Salary range: $165,000 - $205,000 per year`,
  },
  {
    id: 'sample-data', persona: 'data', title: 'Senior Data Analyst, Growth', company: 'Bluefin Health', workplace: 'hybrid', location: 'Chicago, IL',
    description: `About the team
Growth analytics partners with product and marketing on every launch.
Responsibilities:
- Own growth dashboards in Looker and Tableau
- Design and read A/B tests with product managers
- Build trusted dbt models on Snowflake
Requirements:
- 3+ years of experience in analytics
- Expert SQL and strong Python
- Experience with experimentation and statistics
Preferred:
- Airflow
- Healthcare experience
Pay: $110,000 - $135,000 per year`,
  },
  {
    id: 'sample-rn', persona: 'rn', title: 'Registered Nurse - Cardiovascular ICU', company: 'Prairie View Health', workplace: 'onsite', location: 'Dallas, TX',
    description: `Join our CVICU team.
Requirements:
- Active Texas RN license
- BLS and ACLS
- 2+ years ICU experience
- Epic charting
Preferred:
- CCRN
- Ventilator management experience
Pay: $44 - $62 per hour`,
  },
];
