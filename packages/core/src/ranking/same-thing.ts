/**
 * Two names of one thing, or two forms of one word: "SOPs" and "standard operating procedures", "Postgres" and
 * "PostgreSQL", "troubleshoot" and "troubleshooting". A posting that writes both asks for one keyword, and a resume
 * that writes either has it. Only true equals belong here: a related skill (Jest for Cypress) or a wider word
 * (cloud for AWS) never does. Written as a keyword search compares them: lower case, no hyphens or slashes.
 */
const SAME = `
accounts payable, ap
accounts receivable, accounts receivables, ar
accounts payable and receivable, ap ar
profit and loss, p&l
financial planning and analysis, fp&a
gaap, us gaap, u.s. gaap, generally accepted accounting principles
month end close, monthly close, month end closing, month end closes
certified public accountant, cpa, cpa certification, cpa license
reconciliation, reconciliations, reconcile, reconciled, reconciling
account reconciliation, account reconciliations, reconciled accounts, reconciling accounts, reconcile accounts
bank reconciliation, bank reconciliations, reconciled bank accounts, bank recs
forecasting, forecast, forecasts, forecasted
budgeting, budgets, budget management
invoicing, invoices, invoice processing
excel, microsoft excel, ms excel
powerpoint, microsoft powerpoint, ms powerpoint, power point
outlook, microsoft outlook, ms outlook
word, microsoft word, ms word
microsoft teams, ms teams
microsoft office, ms office, microsoft office suite, ms office suite, office suite, microsoft suite
microsoft 365, office 365, office365, ms 365, m365, o365
google workspace, g suite, google suite
key performance indicator, key performance indicators, kpi, kpis
standard operating procedure, standard operating procedures, sop, sops
service level agreement, service level agreements, sla, slas
objectives and key results, okr, okrs
quality assurance, qa
quality control, quality controls, qc
user acceptance testing, uat
root cause analysis, rca
corrective and preventive action, corrective and preventive actions, capa
good manufacturing practices, gmp, cgmp
vital signs, take vital signs, taking vital signs, recording vital signs, vitals, patient vitals
customer relationship management, crm
salesforce, salesforce.com, sfdc
enterprise resource planning, erp
human resources information system, hris
applicant tracking system, applicant tracking systems, ats
point of sale, pos, point of sale systems, pos systems
search engine optimization, seo
search engine marketing, sem
pay per click, ppc
return on ad spend, roas
go to market, gtm
software as a service, saas
request for proposal, request for proposals, requests for proposals, rfp, rfps
artificial intelligence, ai
machine learning, ml
generative ai, gen ai, genai
large language model, large language models, llm, llms
natural language processing, nlp
a b test, a b tests, a b testing, split testing
ci cd, ci cd pipeline, ci cd pipelines, cicd
infrastructure as code, iac
object oriented programming, oop
software development life cycle, software development lifecycle, sdlc
amazon web services, aws
google cloud, google cloud platform, gcp
azure, microsoft azure
azure ad, azure active directory, entra id, microsoft entra id, microsoft entra
active directory, microsoft active directory
kubernetes, k8s
node.js, nodejs, node js, node
react, react.js, reactjs, react js
vue, vue.js, vuejs, vue js
next.js, nextjs, next js
express, express.js, expressjs
power bi, powerbi, microsoft power bi, ms power bi
postgres, postgresql
javascript, js
rest api, rest apis, restful api, restful apis, restful
api, apis
user experience, ux
user interface, ui
ui ux, ux ui
front end, frontend
back end, backend
full stack, fullstack
help desk, helpdesk
ecommerce, e commerce
wi fi, wifi
electronic health record, electronic health records, ehr, ehrs
electronic medical record, electronic medical records, emr, emrs
basic life support, bls
advanced cardiac life support, acls
cardiopulmonary resuscitation, cpr
activities of daily living, adls, adl
vital signs, vitals
certified nursing assistant, cna
treatment plan, treatment plans, treatment planning
care plan, care plans, care planning
lesson plan, lesson plans, lesson planning
individualized education program, individualized education programs, iep, ieps
drivers license, valid drivers license, driving license, current drivers license
clean driving record, good driving record, safe driving record, acceptable driving record, clean mvr, clean motor vehicle record, good mvr
commercial drivers license, cdl
personal protective equipment, ppe
health care, healthcare
record keeping, recordkeeping
time keeping, timekeeping
book keeping, bookkeeping
food prep, food preparation
opening and closing, opening closing
communication, communication skills, written communication, verbal communication, oral communication, communicated, communicate
collaboration, collaborate, collaborated, collaborating, collaborative
mentoring, mentor, mentored, mentorship
prioritization, prioritize, prioritized, prioritizing
multitasking, multi tasking, multitask, multi task, multitasked
attention to detail, detail oriented
adaptability, adaptable
creativity, creative
bilingual spanish, bilingual in spanish, bilingual english spanish, fluent in spanish, spanish fluency
troubleshooting, troubleshoot, troubleshooted, troubleshot
negotiation, negotiations, negotiating, negotiate, negotiated, negotiation skills
welding, welded, weld
painting, painted
research, researches, researched, researching
analysis, analyses, analyze, analyzed, analyzing
data analysis, analyze data, analyzed data, analyzing data, analysis of data, data analytics
project management, manage projects, managed projects, managing projects, manage project
people management, managing people, managed people, manage people, managing team, managing teams, manage a team, managed a team, supervise staff, supervised staff, supervising staff, staff supervision
team leadership, lead a team, led a team, lead teams, led teams, leading teams
stakeholder management, managing stakeholders, managed stakeholders
process improvement, process improvements, improve processes, improved processes, improving processes
`;

const groups: string[][] = SAME.trim()
  .split('\n')
  .map((line) => line.split(',').map((s) => s.trim()));
const groupOf = new Map<string, string[]>();
for (const g of groups) for (const name of g) if (!groupOf.has(name)) groupOf.set(name, g);

/** Every way to write this keyword, itself included; just itself when it has one name. */
export const sameThing = (term: string): readonly string[] => groupOf.get(term) ?? [term];
