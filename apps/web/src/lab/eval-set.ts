/**
 * Hand-labelled pairs for the evidence matcher: does this resume line show what this requirement asks?
 * All text is made up for this purpose (no real postings or resumes). 1 = it does, 0 = it doesn't.
 * Each requirement has one line that shows it (often in different words) and one that shares its words
 * but not its meaning, and for 16 of them a near miss (the same topic, but only read about, assisted with or done
 * by hand); the other requirements' lines in the same field are negatives too, like the rest of a
 * real resume. The same author wrote and labelled every row, so this is a sanity check, not a benchmark.
 */
/** `near`: a near miss, the same topic at the wrong depth or the wrong side of it (read about it, was mentored, ran by hand). */
export interface EvalItem { group: 'tech' | 'data' | 'health' | 'business'; req: string; yes: string; pun: string; near?: string }

export const EVAL_ITEMS: readonly EvalItem[] = [
  { group: 'tech', req: 'Train and ship ranking models in Python with PyTorch', yes: 'Built deep learning recommendation models in PyTorch that raised click-through by 9%', pun: 'Wrote Python scripts that rename files for the finance team', near: 'Presented papers on ranking models at a weekly reading group' },
  { group: 'tech', req: 'Experience leading and mentoring engineers', yes: 'Managed a team of 6 developers and ran their weekly one-on-ones', pun: 'Led the migration of the billing database to PostgreSQL', near: 'Was mentored by a senior engineer during a summer internship' },
  { group: 'business', req: 'Strong written communication', yes: 'Wrote the onboarding guide used by every new hire in the support org', pun: 'Communicated with carriers by phone to reschedule deliveries' },
  { group: 'tech', req: 'Build data pipelines on a cloud warehouse', yes: 'Designed nightly ELT jobs that load 2 TB into Snowflake', pun: 'Built a cloud of tags for the marketing blog', near: 'Queried Snowflake dashboards that the data team built' },
  { group: 'tech', req: 'Comfortable with ambiguity in a fast-moving startup', yes: 'Joined a 12-person seed-stage company and shipped its first three products', pun: 'Moved the startup scripts for the build server to systemd' },
  { group: 'health', req: 'Active RN license', yes: 'Registered nurse, licensed in Texas and Oklahoma', pun: 'Renewed software licenses for 300 employees', near: 'Studying for the NCLEX to become a registered nurse' },
  { group: 'health', req: 'Experience with electronic health records', yes: 'Charted every patient encounter in Epic and trained new staff on it', pun: 'Kept health and safety records for the warehouse' },
  { group: 'health', req: 'Critical care experience', yes: 'Cared for ventilated patients in a 24-bed intensive care unit', pun: 'Took care of critical bug reports for the mobile app', near: 'Shadowed nurses in an intensive care unit for one week' },
  { group: 'health', req: 'Patient education', yes: 'Taught families how to manage insulin at home before discharge', pun: 'Completed continuing education credits in pharmacology' },
  { group: 'data', req: 'Design and analyze A/B tests', yes: 'Ran controlled experiments on checkout pricing and measured lift with confidence intervals', pun: 'Designed the A and B wings of the new office layout', near: 'Read the results of A/B tests the growth team ran' },
  { group: 'data', req: 'Build executive dashboards', yes: 'Created Tableau reports the CFO reviews every Monday', pun: 'Assembled dashboard wiring harnesses for delivery vans', near: 'Checked my team’s numbers on the company’s Tableau dashboards' },
  { group: 'data', req: 'Forecast demand', yes: 'Predicted weekly order volume for 120 stores within 4% error', pun: 'Answered customer demands for refunds over chat' },
  { group: 'tech', req: 'Own the on-call rotation and incident response', yes: 'Was primary pager for payments and wrote postmortems for every outage', pun: 'Called customers to confirm their delivery windows' },
  { group: 'tech', req: 'Scale services to millions of users', yes: 'Re-architected the feed service to handle 40,000 requests per second for 5M users', pun: 'Scaled recipes for the cafeteria serving 200 users', near: 'Built a hobby web app that 40 friends use' },
  { group: 'tech', req: 'Infrastructure as code', yes: 'Defined all AWS resources in Terraform modules reviewed through pull requests', pun: 'Wrote code for the infrastructure team’s holiday party website', near: 'Set up servers by hand in the AWS console' },
  { group: 'tech', req: 'Automated testing', yes: 'Added Playwright end-to-end tests that run on every pull request', pun: 'Tested new recipes for the restaurant menu', near: 'Tested the app by hand before each release' },
  { group: 'tech', req: 'Front-end development with a modern framework', yes: 'Built the customer portal in React with server rendering', pun: 'Worked the front desk at a modern hotel', near: 'Built Java back-end services that the React team called' },
  { group: 'tech', req: 'Containerization', yes: 'Packaged 30 services as Docker images and ran them on Kubernetes', pun: 'Organized shipping containers in the port yard by destination', near: 'Followed the Docker getting-started tutorial' },
  { group: 'tech', req: 'Machine learning in production', yes: 'Deployed a fraud classifier that scores every transaction in under 20 ms', pun: 'Learned the production schedule for a factory line', near: 'Finished an online machine learning course with notebook exercises' },
  { group: 'business', req: 'Stakeholder management', yes: 'Aligned product, legal and sales leaders on the launch plan for a new market', pun: 'Managed the stock room inventory' },
  { group: 'business', req: 'Budget ownership', yes: 'Owned a $2M annual marketing budget and cut cost per lead by 30%', pun: 'Bought budget laptops for the interns' },
  { group: 'business', req: 'Bookkeeping and reconciliation', yes: 'Matched bank statements to the general ledger every month in QuickBooks', pun: 'Kept the books on the shelves in alphabetical order at the library' },
  { group: 'business', req: 'Customer support experience', yes: 'Resolved 60 tickets a day in Zendesk with a 97% satisfaction score', pun: 'Supported the database team with schema changes' },
  { group: 'business', req: 'Sales prospecting', yes: 'Booked 25 first meetings a month through cold outreach to IT directors', pun: 'Prospected for gold on weekends' },
  { group: 'business', req: 'Recruiting and hiring', yes: 'Hired 14 engineers in a year and redesigned the interview loop', pun: 'Hired a moving company for the office relocation' },
  { group: 'business', req: 'Teaching experience', yes: 'Taught algebra to 150 ninth graders each year', pun: 'Was taught to drive a forklift' },
  { group: 'business', req: 'Commercial driver license', yes: 'Hold a Class A CDL with a clean record', pun: 'Drove sales of commercial insurance policies' },
  { group: 'business', req: 'Food safety certification', yes: 'ServSafe Manager certified', pun: 'Certified the safety of the server room fire system' },
  { group: 'business', req: 'Graphic design portfolio', yes: 'Designed brand identities and packaging for 20 local businesses in Figma', pun: 'Managed the investment portfolio of a family office' },
  { group: 'tech', req: 'Security mindset', yes: 'Found and fixed an authentication bypass before release and added threat modeling to design reviews', pun: 'Worked as a security guard at a retail store' },
  { group: 'tech', req: 'Mobile app development', yes: 'Shipped an iOS app in Swift with 50,000 downloads', pun: 'Developed mobile food truck routes' },
  { group: 'health', req: 'Bilingual in Spanish', yes: 'Fluent in Spanish and English; interpreted for patients', pun: 'Visited Spain twice' },
  { group: 'business', req: 'Project management', yes: 'Planned and delivered a 9-month ERP rollout on time across 4 sites', pun: 'Managed my personal projects on GitHub' },
  { group: 'data', req: 'Excel modeling', yes: 'Built three-statement financial models in Excel for acquisitions', pun: 'Excelled at modeling clay sculptures' },
  { group: 'data', req: 'Statistics background', yes: 'Applied regression and survival analysis to churn data', pun: 'Background check completed' },
  { group: 'tech', req: 'Distributed systems', yes: 'Built a Raft-based replicated log used by the storage team', pun: 'Distributed flyers for the community center' },
  { group: 'tech', req: 'APIs and integrations', yes: 'Integrated Stripe and Salesforce through their REST APIs', pun: 'Integrated new hires into team culture', near: 'Logged sales calls in Salesforce every day' },
  { group: 'business', req: 'Social media marketing', yes: 'Grew the brand’s Instagram from 2,000 to 40,000 followers with paid and organic campaigns', pun: 'Marketed social events for the alumni association by email' },
  { group: 'health', req: 'Physical therapy experience', yes: 'Treated post-surgical orthopedic patients in an outpatient rehab clinic', pun: 'Experienced physical stores as a mystery shopper' },
  { group: 'business', req: 'Warehouse operations', yes: 'Supervised picking and packing for 3,000 orders a day', pun: 'Operated the data warehouse for the analytics team' },
  { group: 'tech', req: 'GPU programming', yes: 'Wrote CUDA kernels that sped up image preprocessing 12x', pun: 'Programmed the office TV schedule', near: 'Ordered GPUs and set up workstations for the research lab' },
  { group: 'tech', req: 'SQL proficiency', yes: 'Wrote complex joins and window functions to build cohort tables', pun: 'Sequel to the bestselling novel was proofread by me', near: 'Ran saved SQL reports that a colleague wrote' },
  { group: 'health', req: 'Regulatory compliance', yes: 'Prepared HIPAA audits and closed every finding within 30 days', pun: 'Complied with the dress code' },
  { group: 'business', req: 'Event planning', yes: 'Organized a 1,200-person developer conference end to end', pun: 'Planned event-driven architecture for order processing' },
  { group: 'business', req: 'Vendor negotiation', yes: 'Renegotiated cloud contracts and saved $400K a year', pun: 'Negotiated a raise' },
];

/** (requirement, line, label) rows with the item they came from: the matching line, the look-alike, the near miss if any, and two other lines from the same field. */
export const EVAL_PAIRS: ReadonlyArray<readonly [string, string, 0 | 1, number]> = EVAL_ITEMS.flatMap((it, i) => {
  const same = EVAL_ITEMS.map((x, j) => [x, j] as const).filter(([x, j]) => x.group === it.group && j !== i);
  const others = [1, 2].map((k) => same[(same.findIndex(([, j]) => j > i) + k - 1 + same.length) % same.length]![0].yes);
  return [[it.req, it.yes, 1, i] as const, [it.req, it.pun, 0, i] as const, ...(it.near ? [[it.req, it.near, 0, i] as const] : []), ...others.map((o) => [it.req, o, 0, i] as const)];
});

/** Every distinct text in the set (for embedding ahead of time). */
export const EVAL_TEXTS: string[] = [...new Set(EVAL_PAIRS.flatMap(([a, b]) => [a, b]))];
