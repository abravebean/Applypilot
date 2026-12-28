/**
 * Searches for a whole kind of work ("finance", "cybersecurity jobs"): few titles say the word, so the jobs that are that
 * work count too. A word that means a whole category takes all of it; one that means a part ("accounting" is accountants
 * and bookkeepers, not bank tellers) names the titles it means. Read title by title on the live list of Dec 28, 2026.
 */
import type { Field } from '@applypilot/crawler/src/types.ts';

type Titled = { title: string; field: Field };
interface Kind { fields: Field[]; /** Titles that are this work; every title of the category when left out. */ is?: RegExp; /** Titles that say one of those words and are other work. */ not?: RegExp }

const ALL = (field: Field): Kind => ({ fields: [field] });
const PEOPLE = ALL('people');
const IT = ALL('it');
const HEALTHCARE = ALL('healthcare');

const ACCOUNTING: Kind = {
  fields: ['finance'],
  is: /\b(?:accountants?|accounting|book ?keep\w*|payroll|accounts? (?:payable|receivable)s?|a\/?p|a\/?r|auditors?|audit|controllers?|comptrollers?|tax|cpa|cash appl\w*|general ledger|financial report\w*|month[- ]end|fund account\w*|cost analyst)\b/i,
  not: /premium|field auditor|insurance|loss control|night audit|cod(?:ing|er)|cyber|\bit\b|clinical|claims|compliance audit|systems|onboarding|inventory|consignment|energy|wind tech|aerospace|professional fee|health, safety|operations controller|cost center|\bltl\b|engagement|\bdrg\b|(?:in|out)patient|pasteurizer|logistics|resource controller|distribution center|property manager|product engineer|system controller|medication|\biatf\b/i,
};
const ENGINEERING: Kind = { fields: ['engineering'], is: /\b(?:engineers?|engineering|eng|e\.?i\.?t)\b/i, not: /\bhvac tech|\bsiem\b|\bnifi\b/i };
const RETAIL: Kind = {
  fields: ['hospitality', 'sales'],
  is: /\b(?:retail|stores?|cashiers?|stock(?:er|ing| associate| clerk| team| lead)s?|merchandis\w*|key ?holders?|(?:grocery|deli|bakery|meat|produce|seafood|dairy|floral|courtesy|pick-?up|apparel|front end|service|night|general merchandise|e-?commerce|fuel)\W+(?:\w+ )?(?:associate|bagger|cutter)s?|clerks?|shoppers?|sales associates?|sales lead(?:er)?s?|beauty advisors?|front end|baggers?|boutique|shop (?:manager|associate|assistant)|visual merch\w*|product demonstrators?)\b/i,
  not: /restaurant|kitchen|cook|server|hotel|salon|stylist|groom|barber|front desk|front office|housekeep|laundry|inside sales|outside sales|field sales|\bspa\b|dining|barista|caf[eé]|bartend|esthetic|b2b|solar|catering|starbucks|territory|account|trainer|fitness|leasing|dish/i,
};
const HOSPITALITY: Kind = {
  fields: ['hospitality'],
  is: /\b(?:hotels?|resorts?|restaurants?|cooks?|chefs?|servers?|bartend\w*|barback|bar (?:back|manager|lead|supervisor)|host(?:ess)?|house ?keep\w*|room attendants?|front (?:desk|office)|baristas?|dish ?wash\w*|wait(?:er|ress|staff)|kitchen|culinary|banquets?|catering|night audit\w*|concierge|guest|bell(?:man|person|hop)|bell attendant|food|beverage|dining|bussers?|chili.?s|sommelier|crew (?:member|leader|trainer)|caf[eé]|valet|foh|boh|(?:food|bar) runners?|prep|lodg\w*|hospitality|laundry|casino|bakers?|pastry|events?|(?:front|back) of (?:the )?house|expo|dietary|pizza|line lead|public area)(?![a-z])/i,
  not: /retail|\bstore\b|cashier\/stock|grocery|trash|stylist|salon|\bdeli\b|meat|merchandis|stocker|food (?:clerk|safety)|groom|personal trainer|clerk|demonstrat|bakery|seafood|\bcurl\b/i,
};
const WAREHOUSE: Kind = {
  fields: ['trades', 'operations'],
  is: /\b(?:warehous\w*|fork ?lifts?|materials? handl\w*|order (?:pick\w*|select\w*|fill\w*|puller|builder)|pickers?|packers?|packing associate|packag(?:e|ing) (?:handler|associate|operator)s?|preload\w*|(?:un)?loaders?|shipping|receiv(?:ing|er)|fulfil+ment|distribution (?:center|associate|clerk|operator|supervisor|manager|lead)|reach ?truck|pallet\w*|dock|inventory (?:control )?(?:associate|clerk|specialist|control|coordinator|lead|manager|supervisor|handler|technician)|stock ?room|freight handler|lumper|cycle count\w*|replenish\w*|inbound|outbound|parcel|materials? (?:associate|clerk|coordinator|specialist)|storekeeper|parts (?:clerk|associate|handler|picker))\b/i,
  not: /front.?end loader|driver|loader operator|loader\/|equipment (?:operator|tech)|skid steer|sales|mechanic|planner|heavy|tower loader|\bcnc\b|machine|\bstore\b|dock (?:builder|installer)|dock (?:&|and) door|door (?:&|and) dock|crane|laser|marina|service tech|forklift tech|vehicle inv|\bit asset|relocation|screening|customer solutions|property inventory/i,
};
const RECRUITING: Kind = {
  fields: ['people'],
  is: /\b(?:recruit\w*|talent (?:acqui\w*|sourc\w*|advisor|partner|scout|coordinator|specialist|attraction|consultant|manager|lead)|head of talent|sourc(?:er|ing)|staffing|headhunt\w*|ta (?:partner|specialist|coordinator|manager|lead))\b/i,
  not: /donor|talent development|student recruit|host family|care manager|creators/i,
};
const CUSTOMER_SERVICE: Kind = {
  fields: ['support'],
  is: /\b(?:customer (?:service|support|care|experience|relations|solutions|assistance|contact|advocate|engagement|happiness|satisfaction|sales|rep|associate|specialist|agent)s?|(?:call|contact) cent(?:er|re)|member (?:service|support|care|specialist|advocate|relations|experience|engagement)s?|client (?:service|support|care|experience|relations)s?|(?:service|support|phone|chat|care) (?:rep|agent|associate|advisor|advocate)s?|csr|cx|guest (?:service|support|care)s?|consumer|representatives?)\b/i,
  not: /success|engineer|technical|implementation|cloud|outside sales|behavior|deployment|visual support|gallery|shop support|community service|vending|early childhood|administrator/i,
};
const OPERATIONS: Kind = {
  fields: ['operations'],
  is: /\b(?:operations?|operational|ops|coo|chief operating|(?:general|branch|district|regional|area|site|plant|center|facility|terminal|hub|station|office|business|park|market|division|unit) manager|(?:center|site|division|regional|area) director|logistics|supply chain|chief of staff|gm|business (?:process|transformation)|process (?:improvement|excellence)|dispatch\w*)\b/i,
  not: /property|community association|apartment|sales|sleep|academic|instructor|\b911\b|emergency|police/i,
};
const CYBERSECURITY: Kind = {
  fields: ['security'],
  is: /\bcyber|\b(?:(?:information|network|application|app|product|cloud|data|software|platform|infrastructure|systems?|offensive|enterprise|ai|it|saas|endpoint|hardware|identity|web|api|iot|ot|embedded|container|technology|computer) security|security (?:engineer\w*|analyst|architect\w*|research\w*|risk|compliance|assurance|grc|automation|software|developer|tester|controls assess\w*|incident)|info ?sec\w*|devsecops|appsec|secops|ciso|iss[oem]|pen(?:etration)?[ -]?test\w*|(?:red|blue|purple) team\w*|threat|vulnerab\w*|incident respon\w*|detection|malware|reverse engineer\w*|exploit\w*|soc (?:analyst|engineer|manager|lead|i+)|grc|iam|identity|cryptograph\w*|fedramp|rmf|siem|zero trust|privileged access|pki|information assurance|sailpoint|okta|cmmc|network (?:exploitation|defen\w*))\b/i,
  not: /guard|patrol|\b(?:un)?armed\b|flex officer|physical security|crowd|\bretail|court|behaviou?r(?:al)? threat|threat (?:assessment|seminar)|electronic security|loss prevention|transportation security|surveillance|fingerprint|crime scene|safety officer|firearm|alarm|security officer (?:full|part)|explosives/i,
};
const DESIGN: Kind = { fields: ['design'], not: /linguist|make[- ]?up artist|skincare|labs services/i };
const SCIENCE: Kind = { fields: ['science'], not: /computer lab|account (?:rep|manager)|\bsales\b|visual lab|conference|delivery senior manager|location manager|beekeeping/i };

/** What people type, in small letters without "jobs" and the like. Add a word here only with a look at the jobs it adds. */
const KINDS = new Map<string, Kind>(Object.entries({
  finance: ALL('finance'), healthcare: HEALTHCARE, 'health care': HEALTHCARE, marketing: ALL('marketing'), legal: ALL('legal'), education: ALL('education'),
  'human resources': PEOPLE, hr: PEOPLE, it: IT, 'information technology': IT,
  accounting: ACCOUNTING, engineering: ENGINEERING, retail: RETAIL, hospitality: HOSPITALITY, warehouse: WAREHOUSE, recruiting: RECRUITING, recruitment: RECRUITING,
  'customer service': CUSTOMER_SERVICE, operations: OPERATIONS, cybersecurity: CYBERSECURITY, 'cyber security': CYBERSECURITY, design: DESIGN, science: SCIENCE,
}));

/** Whether a job is the kind of work a search names, when it names nothing else; null for any other search. */
export function kindAsked(said: string): ((j: Titled) => boolean) | null {
  const kind = KINDS.get(said);
  if (!kind) return null;
  const { fields, is, not } = kind;
  return (j) => fields.includes(j.field) && (!is || is.test(j.title)) && !not?.test(j.title);
}
