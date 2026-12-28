/**
 * The skill vocabulary for every line of work: tools, practices, and licenses and certifications, with the
 * spellings postings and resumes use. Read by `skills.ts` through the phrase matcher (`phrases.ts`).
 *
 * One skill per line:
 *   name                      the name is the only spelling
 *   name = other | another    the name and the others are spellings
 *   name: other | another     only the others are spellings (for names that are also plain words)
 * A spelling written with capitals matches only text with those capitals: "Epic" is the records system, "epic"
 * is not; "SOX" is the law, "sox" is not. Plain spellings match any capitalisation, whole words only, and the
 * last word may be plural. A longer spelling wins over a shorter one inside it, so "data warehouse" is not
 * "warehouse" and "commercial driver's license" is not a plain "driver's license".
 *
 * Rules for adding one (the coverage report, `apps/crawler/scripts/skill-coverage.ts`, shows what real postings
 * use and where a spelling matches too much):
 *   - Only what a person can truthfully put on a resume: a tool, a method, a kind of work, a credential.
 *     Not benefits, degrees, soft skills, company types or words that describe the employer.
 *   - A word with an everyday meaning needs capitals or context: "Braze" (to braze is a welder's verb),
 *     "patient triage" (not "triage"), "mental health services" (not the "mental health" of a benefits list).
 *     A missed spelling costs little, because a person's own resume skills are always matched as they wrote
 *     them; a wrong match tells someone a posting asks for a thing it never mentioned.
 *   - Tools and credentials count fully toward a match; practices count half.
 *   - Degrees (BSN, MBA, JD) are left out: education is compared on its own, not as a skill.
 */
export type SkillKind = 'tool' | 'practice' | 'credential';

export interface VocabDef {
  name: string;
  kind: SkillKind;
  spellings: string[];
}

const TOOLS = `
# ---- software, data and AI
react: React | react.js | reactjs | ReactJS | react hooks | react components | react developer | react/redux
react native
angular: Angular | angularjs | angular.js
vue = vue.js | vuejs
next.js = nextjs
svelte: Svelte | sveltekit
redux
tailwind: Tailwind | tailwindcss | tailwind css
django
flask: Flask
fastapi
spring boot = spring framework | spring mvc
rails: ruby on rails | Rails
laravel
php
asp.net = asp.net core | asp.net mvc
scala: Scala
rust: Rust
c++
objective-c = objc
elixir: Elixir
flutter: Flutter
swiftui
xcode
android studio
grpc
websockets = websocket
terraform
ansible
pulumi
cloudformation
helm: Helm | helm charts
argo cd = argocd
kafka = apache kafka
rabbitmq
redis
elasticsearch = elastic search | opensearch
dynamodb
snowflake: Snowflake
bigquery = big query
redshift
databricks
spark: Spark | apache spark | pyspark | spark sql
hadoop
airflow: Airflow | apache airflow
aws emr = amazon emr | emr cluster | emr serverless
tableau
power bi = powerbi
looker: Looker | lookml
pandas
numpy
scikit-learn = sklearn
pytorch
tensorflow
hugging face = huggingface
langchain
llm: LLM | large language model | language model
rag: RAG | retrieval augmented generation
mcp: MCP | model context protocol
claude code
cursor: Cursor
github copilot = Copilot
microsoft copilot = microsoft 365 copilot | copilot for microsoft 365
gpu: GPU | CUDA
datadog
grafana
prometheus
splunk
new relic
pagerduty
circleci
github
bitbucket
oracle: Oracle
sql server = microsoft sql server | mssql | ms sql | t-sql | tsql
etl = etl/elt | elt pipelines
sas: SAS
spss
stata: Stata
amplitude: Amplitude
mixpanel
aws: EC2 | S3 | aws lambda
azure: microsoft azure
gcp: google cloud platform

# ---- IT and security
windows server
windows: Windows
macos = mac os
powershell
active directory = entra id | azure ad | azure active directory
okta
intune
jamf
vmware
hyper-v
cisco: Cisco
palo alto networks = palo alto firewall | pan-os
crowdstrike
edr: EDR | endpoint detection and response
servicenow
sharepoint
google workspace = g suite | gsuite | google suite
microsoft 365 = office 365 | m365 | o365
siem: SIEM
burp suite
wireshark

# ---- engineering, manufacturing and trades
pcb design = PCB | pcb layout | pcba | printed circuit board
altium
fpga
verilog = systemverilog
vhdl
oscilloscope
multimeter
soldering = solder
plc: PLC | plc programming | programmable logic controller
scada
hmi: HMI
ros: ROS | ROS2
mastercam
g-code = gcode
cmm: CMM | coordinate measuring machine
calipers = micrometers
cnc: cnc machine | cnc machining | cnc machinist | lathe | milling machine | machinist
sap: SAP
netsuite = net suite
revit
sketchup
bluebeam
procore
primavera = primavera p6
ms project = microsoft project
civil 3d
cmms = computerized maintenance management system
wms: WMS | warehouse management system
tms: TMS | transportation management system
rf scanner = rf gun | handheld scanner | barcode scanner
forklift = fork lift | fork truck | reach truck | lift truck | forklift operator
pallet jack
hand tools
power tools
zemax

# ---- healthcare
epic: Epic | epic emr | epic ehr | epiccare | epic systems | epic charting
cerner = oracle health
meditech
athenahealth = athena health | athenanet
eclinicalworks = ecw
allscripts
nextgen healthcare = nextgen ehr | nextgen emr
pointclickcare = point click care
dentrix
eaglesoft
ehr = ehr/emr | emr/ehr | emr system | emr software | emr charting | emr documentation | emr experience | electronic health record | electronic medical record | electronic charting
hl7: HL7 | FHIR

# ---- finance and accounting
quickbooks = quick books | qbo
xero
sage intacct = intacct | Sage
workday: Workday
adp: ADP
paychex
gusto: Gusto
bill.com
expensify
concur: Concur | sap concur
coupa
anaplan
adaptive insights = adaptive planning | workday adaptive
hyperion
blackline
bloomberg terminal
yardi
appfolio

# ---- sales, marketing and support
salesforce = sfdc | salesforce.com
hubspot
salesloft
outreach.io
gong: Gong
zoominfo
sales navigator = linkedin sales navigator
cpq: CPQ
crm = customer relationship management
google analytics = ga4
google ads = adwords | google adwords
meta ads = facebook ads | facebook advertising | instagram ads
marketo
mailchimp
klaviyo
pardot
braze: Braze
hootsuite
sprout social
semrush
ahrefs
wordpress
webflow
shopify
canva: Canva
marketing cloud = salesforce marketing cloud
adobe analytics
optimizely
zendesk
intercom: Intercom
freshdesk
service cloud = salesforce service cloud
gainsight
jira service management = jira service desk
five9
genesys
talkdesk

# ---- HR and recruiting
linkedin recruiter
bamboohr = bamboo hr
ukg = ultipro | kronos
paycom
paylocity
rippling: Rippling
icims
taleo
successfactors = sap successfactors
hris = hr information system | human resources information system | hrms | HCM
ats: ATS | applicant tracking system | applicant tracking | greenhouse ats | greenhouse recruiting

# ---- legal
westlaw
lexisnexis = lexis nexis | lexis
relativity: Relativity
ironclad: Ironclad
docusign
clio: Clio

# ---- office
microsoft office = ms office | office suite | microsoft office suite | microsoft suite | microsoft applications
word: Word | microsoft word | ms word | word processing
powerpoint = power point | ms powerpoint | microsoft powerpoint | PPT
outlook: Outlook | microsoft outlook | ms outlook
excel: microsoft excel | ms excel | pivot tables | vlookup | xlookup
google sheets
google docs
microsoft teams = ms teams
microsoft access = ms access
microsoft dynamics = dynamics 365 | dynamics crm
slack: Slack
zoom: Zoom
adobe acrobat = Acrobat
airtable
notion: Notion
asana: Asana
trello
monday.com
smartsheet
visio = microsoft visio | ms visio
confluence: Confluence

# ---- design and media
figma
sketch: Sketch
adobe xd
invision
photoshop = adobe photoshop
illustrator: Illustrator | adobe illustrator
indesign = adobe indesign
after effects
premiere pro = adobe premiere
adobe creative suite = adobe creative cloud | creative suite | creative cloud | adobe suite | adobe cc
blender: Blender
cinema 4d = c4d
maya: Maya | autodesk maya
rhino: Rhino | rhinoceros 3d
keyshot
zbrush
unity: Unity
unreal engine = ue5
framer: Framer
procreate: Procreate
lightroom
davinci resolve
final cut pro = final cut

# ---- science and research
pcr = qpcr | rt-pcr
elisa: ELISA
western blot = western blotting
cell culture = tissue culture | mammalian cell culture
flow cytometry = facs
crispr
ngs: NGS | next-generation sequencing | rna-seq | dna sequencing | illumina
mass spectrometry = lc-ms | mass spec | gc-ms
hplc = uplc | liquid chromatography
chromatography = gas chromatography
microscopy = confocal | electron microscopy | fluorescence microscopy
spectroscopy = nmr | ftir | uv-vis | raman
lims: LIMS
graphpad prism = graphpad
imagej
gis: GIS | arcgis | qgis

# ---- retail, food and hospitality
pos: POS | point of sale | pos system | cash register | toast pos | square pos | clover pos
opentable = open table | resy
hotel pms: opera pms | hotel management system | hotel pms

# ---- education
google classroom
canvas lms: Canvas | canvas lms
blackboard: Blackboard
lms: LMS | learning management system
powerschool
schoology
articulate storyline = articulate 360 | articulate rise
`;

const PRACTICES = `
# ---- software, data and AI
machine learning = ML | ml models | mlops
deep learning = neural networks
nlp: NLP | natural language processing
computer vision
reinforcement learning
generative ai = genai | gen ai
prompt engineering
ai agents = agentic | coding agents | ai agent
model training = training models | fine-tuning | finetuning
distributed systems
system design = systems design | software architecture
code review
infrastructure as code = IaC
data pipelines = data pipeline
data modeling = data modelling | data models | dimensional modeling
data warehouse = data warehousing | data lake | lakehouse
data governance
data visualization = dashboards | dashboard | data viz
data analysis = data analytics | analyzing data | analyze data | quantitative analysis
statistics = statistical analysis | statistical modeling | statistical methods | biostatistics | regression analysis | hypothesis testing
a/b testing = ab testing | split testing | a/b tests | online experiments | experimentation platform
apis: API | api design | api integration | api development
backend = back-end | backend development | server-side
frontend = front-end | frontend development
full stack = fullstack
object-oriented programming = object oriented | oop
data structures = algorithms | algorithm design | algorithm development | design algorithms
unit testing = unit tests
debugging
performance optimization = performance tuning
observability
on-call = on call rotation
devops = devsecops
site reliability: SRE | site reliability | site reliability engineering | SLOs | service level objectives | error budgets
cloud infrastructure
platform engineering
gitops
data engineering: data engineering experience | data engineering principles | data engineering practices | experience in data engineering | experience with data engineering
embedded systems = embedded software | firmware | embedded c | rtos | microcontrollers
robotics

# ---- IT and security
dns: DNS
dhcp: DHCP
tcp/ip
vpn: VPN
sso: SSO | single sign-on
iam: IAM | identity and access management | access management
mdm: MDM | mobile device management | endpoint management
help desk = helpdesk | service desk | desktop support | IT support
ticketing = ticketing system | support tickets
troubleshooting = troubleshoot
system administration = systems administration | sysadmin | systems administrator
networking: network engineering | network administration | computer networking | routing and switching | network infrastructure | networking fundamentals | network protocols
firewalls = firewall
virtualization
patch management = patching
disaster recovery = business continuity
network security
cloud security
application security = appsec
application security testing: SAST | DAST | static application security testing | dynamic application security testing
grc: GRC | governance risk and compliance
vulnerability management = vulnerability assessment | vulnerability scanning
incident response
threat modeling = threat modelling
risk assessment
security operations: SOC | security operations | security operations center | detection and response
soc 2 = soc2 | soc ii
iso 27001
nist: NIST
fedramp
pci dss = pci compliance | PCI
hipaa
gdpr
ccpa
owasp
access control = badging | visitor management

# ---- engineering and manufacturing
lean: lean manufacturing | lean principles | lean methodology | lean methodologies | lean tools | lean practices
six sigma = green belt | black belt | dmaic
5s: 5S
kaizen
root cause analysis = root cause | RCA | 5 whys | fishbone
capa: CAPA | corrective and preventive action | corrective action
fmea = dfmea | pfmea
spc: SPC | statistical process control
dfm: DFM | DFMA | design for manufacturing | design for manufacturability
gmp = cgmp | good manufacturing practice
iso 9001
as9100
iso 13485
ppap
apqp
bom: BOM | bill of materials
mrp: MRP | material requirements planning
blueprint reading = blueprints | read blueprints | technical drawings | engineering drawings
schematics = schematic | wiring diagrams | electrical schematics | schematic capture
quality control = QC | quality inspection | visual inspection | first article inspection
quality assurance = QA
quality management = QMS | quality management system | quality systems
systems engineering = requirements management | mbse | systems integration | verification and validation
mechanical design
electrical design = circuit design | analog design | digital design | analog circuits | power electronics | schematic design
test engineering = test equipment | test procedures | data acquisition | DAQ
manufacturing engineering = manufacturing processes | process engineering | new product introduction
rf engineering = rf design | rf circuits | rf test | rf testing | rf front end | antenna design | antennas
optics = optical design | lasers | photonics
semiconductor = wafer fab | lithography | cleanroom | clean room
power systems = power distribution | switchgear | substations | relay protection
avionics
propulsion
batteries = battery systems | lithium-ion | battery management system
injection molding
sheet metal
materials science = metallurgy

# ---- trades, warehouse and driving
preventive maintenance = preventative maintenance
equipment maintenance = machine maintenance | maintenance and repair | equipment repair | repair and maintenance
mechanical aptitude = mechanically inclined | mechanical skills | mechanical ability
electrical work = electrical wiring | electrical troubleshooting | electrical repair | electrical installation | electrical systems | low voltage | electrician
hydraulics = hydraulic | hydraulic systems
pneumatics = pneumatic | pneumatic systems
welding = welder | mig welding | tig welding | MIG | TIG | arc welding | stick welding
assembly: mechanical assembly | electrical assembly | assembly line | product assembly | sub-assembly | subassembly
plumbing = plumber | pipefitting | pipe fitting
hvac = hvac/r | hvacr | heating and cooling
refrigeration
boilers and chillers = boilers | boiler | chillers | chiller
carpentry = carpenter | finish carpentry
drywall
painting = painter
flooring
roofing
concrete and masonry = concrete work | concrete finishing | masonry
landscaping = lawn care | groundskeeping | grounds maintenance
janitorial = janitor | commercial cleaning | custodial services | custodial work | school custodian | building custodian
pest control
appliance repair
cabling = structured cabling | fiber optic | fiber splicing | low voltage cabling
solar installation = solar panels | solar pv | photovoltaic
construction: construction site | construction experience | general construction | commercial construction | residential construction
construction management = construction project management | site supervision | subcontractors | submittals | punch list
estimating = cost estimating | takeoffs | quantity takeoff
permitting = building codes | code compliance | zoning
surveying = land surveying
heavy equipment = heavy machinery | excavator | bulldozer | backhoe | skid steer
crane = overhead crane | crane operator | rigger
diesel = diesel engines | diesel mechanic | diesel repair
automotive repair = auto repair | automotive technician | auto mechanic | vehicle maintenance | vehicle repair | oil changes | brake repair
osha: OSHA | osha regulations | osha standards | osha compliance
ppe: PPE | personal protective equipment
lockout tagout = LOTO
workplace safety = safety procedures | safety standards | safety protocols | safety regulations | safety compliance | health and safety | environmental health and safety | EHS | EH&S | safety training | safety guidelines
hazardous materials = hazmat | hazardous waste | HAZWOPER
warehouse = warehousing | warehouse operations | distribution center | fulfillment center
shipping and receiving = shipping receiving
picking and packing = pick and pack | order picking | pick pack | order fulfillment
inventory management = inventory control | cycle counting | stock control | inventory tracking
material handling
loading and unloading = load and unload | unloading trucks | loading trucks
delivery driving = delivery driver | route delivery | local deliveries
dot regulations = dot compliance | dot physical | DOT | fmcsa | hours of service
clean driving record = clean mvr | clean motor vehicle record | good driving record | safe driving record | clean driving history

# ---- operations and supply chain
logistics
supply chain = supply chain management
procurement = strategic sourcing | purchasing | purchase orders
vendor management = supplier management | supplier relationships | vendor relations | vendor relationships
demand planning = demand forecasting
production planning = production scheduling | production control
s&op = sales and operations planning
dispatch = dispatching | dispatcher
fleet management = fleet maintenance | fleet operations
route planning = route optimization
freight = ltl | freight forwarding | bill of lading | freight brokerage
customs = customs compliance | incoterms | customs brokerage | import/export
facilities management = facilities maintenance | building maintenance | facility maintenance
operations management = business operations | daily operations | day-to-day operations
process improvement = process optimization | continuous improvement | process redesign | streamline processes
project management = managing projects | project planning | project delivery | project execution | project plans | manage projects
program management = technical program management | managing programs
project coordination = coordinating projects | coordinate projects
stakeholder management = stakeholder engagement | stakeholder communication | managing stakeholders
change management = organizational change
risk management = risk mitigation | risk analysis | enterprise risk
kanban
okrs: OKR | objectives and key results
kpis: KPI | key performance indicators
sops: SOP | standard operating procedures
business analysis = requirements analysis | process mapping | gap analysis
consulting = management consulting | client engagements
people management = team management | team leadership | supervisory experience | supervisory | direct reports | managing teams | manage a team | managing a team | lead a team | leading a team | managed a team | led a team | supervising staff | supervise staff
staff training = training new hires | training staff | train new employees | training new employees | employee training | train staff
budgeting = budget management | budget planning | budget preparation | annual budget
forecasting = sales forecasting
p&l = profit and loss | p&l management
erp = enterprise resource planning

# ---- product
product management = product ownership
product roadmap = product roadmaps | roadmapping
product strategy = product vision
product requirements = PRD | user stories | acceptance criteria | product specs | requirements gathering | business requirements | functional requirements
backlog management = backlog grooming | backlog refinement | sprint planning
user research = customer research | user interviews | customer interviews | usability testing | usability studies | user testing | customer discovery
product analytics = product metrics | success metrics | funnel analysis | cohort analysis
product launch = launch planning
pricing strategy = pricing models | pricing analysis
gtm: GTM | go-to-market

# ---- healthcare
patient care = direct patient care | bedside care | bedside nursing | patient centered care | nursing care | clinical care
vital signs = taking vitals | take vital signs | taking vital signs | recorded vital signs | patient vitals | take vitals | obtain vitals | check vitals
medication administration = administer medications | administering medications | med pass | medication management | medication reconciliation
iv therapy = iv insertion | iv starts | iv infusion | infusion therapy | infusion nursing | intravenous
wound care = dressing changes
charting: patient charting | medical charting | accurate charting | timely charting | clinical documentation | nursing documentation | medical documentation
triage: patient triage | nurse triage | telephone triage | triage patients | triaging patients | clinical triage | triage nurse
care coordination = care management | care plans | care planning
treatment planning = treatment plan
medical records = patient records
case management = caseload
discharge planning
patient education = health education | patient teaching
infection control = infection prevention | sterile technique | aseptic technique
cardiac monitoring = telemetry unit | telemetry monitoring | cardiac telemetry | telemetry nurse | telemetry experience | telemetry floor | ekg | ecg | rhythm interpretation
icu = intensive care | critical care | micu | sicu | cvicu
emergency care: emergency department | emergency room | emergency medicine | emergency nursing | trauma center | trauma nursing
med-surg = medical surgical
operating room = perioperative | surgical technologist | surgical tech | scrub tech | circulating nurse | surgical services
labor and delivery = obstetrics | ob/gyn | obgyn | postpartum | mother baby
nicu = neonatal
pediatrics = pediatric | peds
long-term care = skilled nursing | SNF | assisted living | memory care | nursing home | geriatric | geriatrics
home health = home care | home healthcare | in-home care
hospice = palliative care
oncology = chemotherapy | cancer care
cardiology = cardiac care | cath lab | cardiovascular
dialysis = hemodialysis | nephrology
behavioral health = mental health services | mental health treatment | mental health counseling | mental health care | mental health setting | mental health professional | psychiatric | psychiatry
substance abuse = substance use | addiction treatment | addiction | chemical dependency
telehealth = telemedicine | virtual care
primary care = family medicine | internal medicine | family practice
urgent care
rehabilitation = rehab
laboratory: laboratory experience | lab experience | laboratory setting | laboratory techniques | laboratory equipment | laboratory procedures | laboratory testing | lab testing | laboratory work | lab work | specimen collection | specimen processing | clinical laboratory | medical laboratory | CLIA
phlebotomy = phlebotomist | venipuncture | blood draws
pharmacy = dispensing | sterile compounding | prescription processing
medical terminology
medical coding = icd-10 | cpt codes | hcpcs
medical billing = revenue cycle | revenue cycle management | claims submission | denials management | insurance billing | patient billing | billing and coding
insurance verification = eligibility verification | verify insurance | benefits verification | insurance eligibility
prior authorization = prior auth | pre-authorization | preauthorization | precertification
patient scheduling = appointment scheduling | scheduling appointments | patient registration | patient intake
clinical research = clinical trials | clinical studies | clinical study
good clinical practice = ich gcp | gcp guidelines | ICH
irb: IRB | institutional review board
fda regulations = FDA | 21 cfr | fda compliance
quality improvement: quality improvement initiatives | quality improvement projects | quality improvement program | clinical quality improvement | performance improvement projects
utilization review = utilization management
caregiving = caregiver | activities of daily living | adls | personal care aide | personal care assistant | personal care services | companion care
dementia care = alzheimer's | dementia
sterile processing = sterilization | central sterile
veterinary = vet tech | veterinary technician | animal care | animal handling | veterinary assistant
medicare = medicaid | medi-cal
public health = epidemiology
aba therapy = applied behavior analysis
radiology = x-ray | radiography | mri | ct scan
sonography = ultrasound
physical therapy = occupational therapy | speech therapy | respiratory therapy

# ---- finance and accounting
accounting = accountant | general accounting | accounting principles
gaap = us gaap | generally accepted accounting principles
ifrs
sox: SOX | sarbanes-oxley
revenue recognition = asc 606
fp&a = financial planning and analysis | financial planning & analysis | strategic finance
corporate finance
financial modeling = financial models | financial modelling
financial reporting = financial statements | financial reports
financial analysis
variance analysis
general ledger = gl accounting | gl accounts | gl reconciliations
journal entries
month-end close = month end | year-end close | close process | monthly close | financial close
reconciliation = account reconciliation | bank reconciliation | balance sheet reconciliation | reconciling
accounts payable = ap/ar | ar/ap
accounts receivable = ap/ar | ar/ap
payroll = payroll processing | payroll administration
bookkeeping = bookkeeper
invoicing = invoices | invoice processing
billing = billing systems
collections: debt collection | collection calls | collections experience | past due accounts | collections specialist
tax preparation = tax returns | tax compliance | tax accounting | income tax | tax filings | tax provision | sales tax
auditing = internal audit | external audit | financial audit | audit support | external auditors
internal controls
cost accounting
fixed assets
accruals = accrual accounting
treasury = cash management | cash flow management | cash flow forecasting
underwriting = underwriter
credit analysis = credit risk | credit underwriting
loan processing = loan origination | loan servicing | mortgage loans | mortgage lending | mortgage processing | mortgage underwriting
aml = anti-money laundering
kyc: KYC | know your customer
valuation: valuation models | valuation analysis | business valuation | valuation methodologies | dcf | discounted cash flow
m&a = mergers and acquisitions
due diligence
investment banking
private equity: private equity experience | private equity investing | private equity funds | pe/vc
equity research
portfolio management = investment portfolio
big 4 = big four | public accounting
insurance claims = claims processing | claims adjusting | claims handling | claims management | claims adjuster | medical claims
actuarial = actuary
sec reporting = sec filings
wealth management = financial advising | financial advisor | financial planner
accounting software = accounting systems
property management = leasing | tenant relations

# ---- sales
cold calling = cold calls | cold outreach | cold emailing
prospecting = outbound prospecting
sales development: sales development experience | experience in sales development | sales development programs
lead generation = lead gen | generating leads | lead qualification
account management = managing accounts | manage accounts
business development = biz dev
b2b = b2b sales | business to business
b2c = business to consumer | d2c | DTC | direct to consumer
saas = software as a service | saas sales
enterprise sales = enterprise accounts
inside sales
outside sales = field sales | door-to-door
consultative selling = solution selling | value selling | consultative sales | consultative approach
meddic = meddpicc | spin selling
negotiation = negotiating | contract negotiation | negotiation skills
quota attainment = quota | sales targets | revenue targets | sales goals | sales quota
pipeline management = sales pipeline | pipeline generation | building pipeline
territory management = territory planning
upselling = upsell | cross-selling | cross-sell
renewals = renewal | contract renewals
full sales cycle = full-cycle sales | sales cycle | closing deals
sales operations = sales ops | revenue operations | revops
sales enablement
channel sales = channel partners | partner sales | resellers
product demos = product demonstrations | product demo | software demos | sales demos | discovery calls
rfp: RFP | RFI | request for proposal
presales = pre-sales | sales engineering | solutions engineering | solution engineering | solutions consulting
customer success = customer success management
account planning = account plans | strategic accounts | key accounts | named accounts
new business: new business development | new logo | net new business
customer retention = churn reduction | reduce churn
retail sales = sales associate | sales floor

# ---- marketing and content
seo = search engine optimization | seo/sem | sem/seo
landing pages = landing page
sem: search engine marketing | paid search | PPC | pay-per-click | seo/sem | sem/seo
paid social = social ads
paid media = paid advertising | paid acquisition | digital advertising | media buying | programmatic advertising
social media = social media marketing | social media management | social media content | social media strategy | social channels | social media platforms | social media accounts | social platforms
content marketing = content strategy | content creation | content development | content calendar | editorial calendar
copywriting = copywriter | writing copy
email marketing = email campaigns | newsletters | newsletter | lifecycle marketing
marketing automation
demand generation = demand gen
product marketing = product positioning | product messaging | messaging and positioning | positioning and messaging
brand marketing = brand strategy | brand management | brand identity | brand guidelines | brand awareness
abm: ABM | account-based marketing
growth marketing = performance marketing | user acquisition
influencer marketing = influencers | creator partnerships
affiliate marketing
event marketing = field marketing | trade shows | tradeshows | webinars | event management
event planning = event coordination | planning events | event logistics | meeting planning
public relations = media relations | press releases
market research = competitive analysis | competitive intelligence | market analysis
campaign management = marketing campaigns | campaign execution | campaign performance | integrated campaigns
conversion rate optimization = landing page optimization | conversion optimization
marketing analytics = marketing metrics | campaign analytics | marketing attribution
digital marketing
e-commerce = ecommerce | online store
video editing = video production | videography
photography = photo editing
technical writing = api documentation | user guides | user manuals | technical documentation
proofreading = copy editing | copyediting | editing and proofreading | line editing
journalism = news writing | ap style
grant writing = grant proposals
fundraising = donor relations | major gifts | annual giving
community management = community building | online community
content management system

# ---- customer support
customer service = customer care | client service | client services | guest service
customer support = technical support | tech support | product support | tier 1 support | tier 2 support
call center = contact center | inbound calls | outbound calls | high call volume
live chat = chat support
answering phones = phone support | multi-line phone | phone system | phone etiquette | switchboard | answer phones
csat: CSAT | customer satisfaction | NPS | net promoter
sla: SLA | service level agreement
escalation management = handling escalations | managing escalations | customer escalations
conflict resolution = de-escalation | conflict management | difficult customers | dispute resolution
customer onboarding = client onboarding | onboarding new customers | customer implementation
knowledge base = help center | help articles
qbr: QBR | quarterly business reviews
typing = WPM | words per minute | typing speed | 10-key | ten key
data entry = entering data | data input

# ---- HR and recruiting
recruiting: recruiting experience | recruitment experience | full-cycle recruiting | full lifecycle recruiting | full-cycle recruitment | corporate recruiting | agency recruiting | high-volume recruiting | campus recruiting | university recruiting | executive search | talent acquisition experience | experience in talent acquisition | experience in recruiting | talent acquisition strategy | talent acquisition strategies | recruiting strategy | recruiting strategies
candidate sourcing = sourcing candidates | talent sourcing | boolean search | passive candidates | talent pipelines | talent pipeline | candidate pipelines | candidate pipeline
technical recruiting = technical recruiter | engineering recruiting
interviewing: conducting interviews | interview scheduling | candidate interviews | structured interviews | interviewing candidates | interview candidates
employee relations = workplace investigations | employee investigations | labor relations
performance management = performance reviews | performance evaluations | performance appraisals | performance improvement plans
compensation analysis = salary benchmarking | compensation planning | design compensation programs | designing compensation programs | compensation program design | salary structures | designing compensation structures | job leveling
total rewards: experience in total rewards | experience with total rewards | background in total rewards
benefits administration = open enrollment | benefits enrollment
employee onboarding = new hire onboarding | onboarding new hires | new hire orientation | new employee orientation | offboarding
employment law = labor law | wage and hour
hr compliance = employment compliance | fmla administration | leave administration | leave of absence administration | eeo-1 reporting
workforce planning = headcount planning | succession planning | org design | organizational design | organizational development
learning and development = l&d | talent development
employee engagement = engagement surveys | retention strategies
hr business partner = hrbp | hr generalist | human resources generalist

# ---- legal
contract management = contract drafting | contract review | drafting contracts | reviewing contracts | contract administration | commercial contracts | commercial agreements | vendor contracts | negotiating contracts | NDAs | MSAs | master service agreements | CLM | contract lifecycle management | contract lifecycle | commercial contracting | vendor agreements | contract templates
legal research = legal writing | legal analysis | case law
litigation = litigation support | trial preparation | depositions | pleadings
e-discovery = ediscovery | document review
intellectual property = patent prosecution | patent law | trademark law | copyright law | patent portfolio | ip portfolio
data privacy = privacy law | data protection | privacy compliance | privacy program | privacy regulations
regulatory compliance = compliance program | compliance monitoring | compliance management | regulatory requirements | compliance policies | regulatory filings
regulatory affairs = regulatory submissions | regulatory strategy
corporate governance = board governance | entity management | corporate secretary
securities law = securities regulations | securities filings
legal operations = legal ops | matter management | outside counsel management | managing outside counsel | manage outside counsel | outside counsel relationships
paralegal = legal assistant
export compliance = trade compliance | export licensing | itar compliance | ear compliance | export control compliance | OFAC
policy writing = policy development | drafting policies | writing policies | develop policies
court filings = e-filing | docketing

# ---- education and training
teaching = classroom teaching | teaching experience | classroom instruction | lecturing
classroom management
lesson planning = lesson plans | unit plans | planning lessons
curriculum development = curriculum design | curriculum | curriculum planning | instructional materials | course design | course development
instructional design = e-learning | elearning | adult learning | ADDIE | learning design
differentiated instruction = differentiate instruction
special education = SPED | IEP | individualized education program | 504 plans | special needs | students with disabilities
esl = ELL | english as a second language | english language learners | tesol | tefl | esol
early childhood education = early childhood | preschool | pre-k | child development | toddlers | infant care | daycare center | daycare teacher | childcare center | child care center | childcare experience | child care experience | childcare provider
k-12 = elementary education | secondary education | elementary school | middle school
tutoring = tutor | tutored
student assessment = formative assessment | summative assessment | grading papers | grading assignments | standardized testing | progress monitoring
student services = academic advising | student advising | student affairs | admissions counseling | enrollment management | financial aid | registrar
higher education = higher ed | postsecondary
behavior management = pbis | behavior intervention | behavior plans
parent communication = parent conferences | family engagement | parent engagement
stem education = stem curriculum | stem teaching | stem programs
montessori
training facilitation = facilitation | facilitating training | workshop facilitation | train the trainer | delivering training | training delivery | instructor-led training | training sessions
presentations = public speaking | presentation skills

# ---- retail, food and hospitality
cash handling = handling cash | cash drawer | cashier | cashiering | money handling | processing payments | handle cash
merchandising = visual merchandising | planograms | planogram | product displays | merchandise displays | merchandiser
stocking = restocking | stock shelves | stocking shelves | replenishment | stocker
loss prevention = shrinkage | asset protection | theft prevention
food safety = haccp | food sanitation | food handling | sanitation standards | safe food handling | health codes
cooking = food preparation | food prep | prep cook | line cook | culinary | kitchen prep | meal preparation | knife skills | grill cook
barista = latte art | espresso drinks | coffee drinks
bartending = bartender | mixology | cocktails
food service = table service | fine dining | serving food | waitstaff | waiter | waitress | restaurant server | serving guests | food and beverage | f&b | banquet | catering experience | catering events
housekeeping = room attendant | room cleaning | laundry
front desk = reception | receptionist | guest services | guest relations | greeting guests | greeting visitors
reservations = reservation systems
hospitality: hotel experience | hotel operations | hospitality industry | hospitality experience | resort experience | guest experience
retail: retail experience | retail environment | retail store | store operations | retail operations | retail management | store management
store opening and closing = opening and closing | open and close | closing duties | opening duties | key holder | keyholder
staff scheduling = shift scheduling | employee scheduling | scheduling staff

# ---- office and admin
spreadsheets = spreadsheet
calendar management = calendaring | managing calendars | manage calendars | complex calendars | scheduling meetings | meeting scheduling | calendar coordination
travel arrangements = travel coordination | booking travel | travel booking | travel logistics
expense reports = expense report | expense reporting | expense management | processing expenses
meeting minutes = meeting notes | taking minutes | note taking | meeting agendas
records management = record keeping | recordkeeping | document management | maintaining records | maintain records | document control | filing systems
office management = office administration | office operations | ordering supplies
executive support = executive assistant | c-suite support | supporting executives
administrative support = administrative assistant | admin support | administrative duties | administrative tasks | clerical
transcription = dictation
correspondence

# ---- design
ux design = UX | user experience design | ui/ux | ux/ui
ui design = user interface design | interface design | ui/ux | ux/ui
interaction design
visual design
graphic design
product design
design systems = design system | component library
wireframing = wireframes | wireframe | mockups | mockup | user flows | journey mapping | information architecture | storyboards | storyboarding
typography
motion design = motion graphics | 2d animation | 3d animation | character animation | animator
illustration = digital illustration
3d modeling = 3d modelling | 3d rendering | 3d models | 3d design
industrial design
packaging design = package design
print design = print production | prepress
interior design = space planning
presentation design = pitch decks | slide decks
art direction = creative direction
game design = level design | game development

# ---- science and research
molecular biology = molecular cloning | dna extraction | rna extraction | gel electrophoresis
biochemistry = protein purification | protein expression
cell biology
immunology = immunoassays
assay development = assays | bioassays | assay validation
in vivo = animal models | animal studies | mouse models | in vitro
bioinformatics = computational biology | genomics | proteomics
chemistry = analytical chemistry | organic chemistry | synthetic chemistry | medicinal chemistry | organic synthesis
glp: GLP | good laboratory practice
wet lab = pipetting | sample preparation | sample prep | lab techniques | bench work
lab safety = biosafety | chemical safety
experimental design = design of experiments
scientific writing = manuscripts | publications | peer-reviewed | technical reports | research papers
literature review = literature search
field work = fieldwork | field sampling | field research | sample collection

# ---- security work and languages
security patrol = patrolling | patrols | foot patrol
surveillance = cctv | camera monitoring | security cameras | alarm systems
incident reports = incident report | incident reporting | report writing
law enforcement = police | corrections officer | correctional
bilingual = multilingual | bi-lingual
asl: ASL | american sign language | sign language
translation = translator | translating documents | medical interpreter | language interpreter | interpreting services | interpretation services
`;

const CREDENTIALS = `
# ---- healthcare
rn = registered nurse | rn license | r.n
lpn = lvn | licensed practical nurse | licensed vocational nurse
cna = certified nursing assistant | certified nurse aide | certified nurse assistant | nursing assistant | nurse aide | stna
nursing license = compact license | multistate license
nurse practitioner = aprn | fnp | NP
physician assistant = pa-c
emt = emt-b | emergency medical technician
paramedic
bls = basic life support
acls = advanced cardiac life support | advanced cardiovascular life support
pals: PALS | pediatric advanced life support
nrp: NRP | neonatal resuscitation
cpr = cardiopulmonary resuscitation
first aid
certified medical assistant = registered medical assistant | ccma
pharmacy technician = cpht | certified pharmacy technician | pharmacy tech
pharmacist license = registered pharmacist | rph | licensed pharmacist
dental hygienist = rdh | registered dental hygienist
dental assistant = rda | registered dental assistant | certified dental assistant
radiologic technologist = arrt | rad tech | radiology technologist | x-ray technician | radiographer
sonographer = rdms | ultrasound technologist | ultrasound tech
respiratory therapist = RRT
physical therapist = DPT | physical therapist assistant | physical therapy license
occupational therapist = cota | occupational therapy license
speech-language pathologist = speech language pathology | SLP | ccc-slp | speech therapist
social work license: lcsw | lmsw | licensed clinical social worker | licensed social worker
counseling license: lpc | lmft | lmhc | lpcc | licensed professional counselor | licensed marriage and family therapist | licensed mental health counselor
bcba = board certified behavior analyst
rbt: RBT | registered behavior technician
certified professional coder = rhit | rhia
home health aide = HHA | certified home health aide
dea license = dea registration
board certification = board certified | board eligible
medical license = state medical license | licensed physician

# ---- driving, trades and safety
driver's license = drivers license | driver license | driving license
cdl = commercial driver's license | commercial drivers license | commercial driver license
cdl class a = class a cdl | cdl-a | class a license | class a driver
cdl class b = class b cdl | cdl-b | class b license | class b driver
hazmat endorsement = tanker endorsement | twic card | TWIC
forklift certification = forklift certified | certified forklift operator | forklift license | powered industrial truck
osha 10 = osha 30 | osha certification | osha certified
epa 608 = epa certification | epa certified | epa universal | section 608
journeyman license = journeyman electrician | journeyman plumber | journeyman | master electrician | master plumber | electrical license | electrician license | plumbing license | contractor license | contractor's license
ase certification = ase certified | ASE
welding certification = certified welder | aws d1.1
nccer
guard card = security guard license | security license | guard license
firearms permit = concealed carry | firearm permit

# ---- finance, insurance and real estate
cpa: certified public accountant | cpa license | cpa certification | cpa candidate | cpa eligible | cpa exam | active cpa | licensed cpa | cpa required | cpa preferred
cfa = chartered financial analyst
investment foundations: cfa institute investment foundations | CFA Investment Foundations
cfp: CFP | certified financial planner
certified management accountant
enrolled agent
series 7 = series 63 | series 65 | series 66 | series 6 | finra license | securities license
insurance license = property and casualty license | p&c license | life and health license | licensed insurance agent | adjuster license | insurance producer license
real estate license = realtor | licensed real estate agent | broker license
notary = notary public
nmls = mlo license

# ---- IT, security and projects
cissp
cism
cisa: CISA
oscp
security+ = comptia security+
ceh: CEH | certified ethical hacker
comptia a+ = a+ certification | a+ certified
network+ = comptia network+
ccna
ccnp
itil
aws certification = aws certified
pmp = project management professional
capm
certified scrum master = scrum master certification | csm certification
safe: SAFe | scaled agile
prince2
cipp = cipm | iapp certification

# ---- HR, legal and education
phr = sphr
shrm-cp = shrm-scp | shrm certification | shrm certified
bar admission = admitted to the bar | state bar | bar membership | licensed attorney | licensed to practice law | member of the bar | bar license
teaching license = teaching certificate | teaching credential | teacher certification | teaching certification | certified teacher | licensed teacher | educator license | teaching licensure
cda credential = child development associate

# ---- food, hospitality and personal care
servsafe = serv safe | food protection manager | food manager certification
food handler card = food handler | food handlers | food handler's card | food handler certification | food handlers permit | food handler permit
alcohol server certification = tabc | tips certified | tips certification | rbs certification | alcohol server | responsible beverage
cosmetology license = cosmetologist | esthetician license | barber license | licensed esthetician | licensed cosmetologist
massage therapy license = licensed massage therapist | lmt
`;

/** Languages need context, except Spanish: "French" alone is as often a cuisine or a press as a language. */
const LANGUAGES = ['french', 'german', 'italian', 'portuguese', 'mandarin', 'cantonese', 'chinese', 'japanese', 'korean', 'vietnamese', 'arabic', 'hindi', 'tagalog', 'russian', 'polish', 'haitian creole'];
const languageSpellings = (l: string) => [
  `fluent in ${l}`,
  `fluency in ${l}`,
  `proficient in ${l}`,
  `proficiency in ${l}`,
  `${l} speaking`,
  `${l} speaker`,
  `${l} language`,
  `${l} fluency`,
  `${l} proficiency`,
  `bilingual ${l}`,
  `bilingual in ${l}`,
  `native ${l}`,
  `speak ${l}`,
  `speaks ${l}`,
  `${l} and english`,
  `english and ${l}`,
  `english/${l}`,
  `${l}/english`,
];

/** Last words that are not the plural of a skill word: "sales" is not several of "sale", "direct reports" are people. */
const NO_SINGULAR = new Set(['sales', 'operations', 'relations', 'affairs', 'communications', 'services', 'reports', 'minutes', 'series', 'needs']);

/**
 * "user stories" also reads as "user story". Only for a spelling of two or more plain words, where the words
 * before the last keep the meaning: a lone "customs" or "depositions" has a singular that means something else.
 */
function singular(spelling: string): string | null {
  if (/[A-Z]/.test(spelling)) return null;
  const m = /^(.*[ /-])([a-z]+)$/.exec(spelling);
  if (!m) return null;
  const last = m[2]!;
  if (last.length < 5 || !last.endsWith('s') || /(ss|us|is|ics)$/.test(last) || NO_SINGULAR.has(last)) return null;
  const base = /(sses|ches|shes|xes)$/.test(last) ? last.slice(0, -2) : last.endsWith('ies') ? `${last.slice(0, -3)}y` : last.slice(0, -1);
  return m[1]! + base;
}

function parse(kind: SkillKind, block: string): VocabDef[] {
  const out: VocabDef[] = [];
  for (const raw of block.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(.+?)\s*([=:])\s+(.+)$/.exec(line);
    const name = (m ? m[1]! : line).trim();
    const others = m ? m[3]!.split('|').map((s) => s.trim()).filter(Boolean) : [];
    const spellings = !m || m[2] === '=' ? [name, ...others] : others;
    // A tool's name is a name: "Google Sheets" is not "a Google sheet".
    const more = kind === 'tool' ? [] : spellings.map(singular).filter((x): x is string => x !== null && !spellings.includes(x));
    out.push({ name, kind, spellings: [...spellings, ...more] });
  }
  return out;
}

export const VOCAB: readonly VocabDef[] = [
  ...parse('tool', TOOLS),
  ...parse('practice', PRACTICES),
  ...parse('credential', CREDENTIALS),
  { name: 'spanish', kind: 'tool', spellings: ['spanish', ...languageSpellings('spanish')] },
  ...LANGUAGES.map((l): VocabDef => ({ name: l, kind: 'tool', spellings: languageSpellings(l) })),
];
