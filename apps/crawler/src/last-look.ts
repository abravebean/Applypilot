/**
 * A last look at a kind of work the rules in classify.ts gave a title, for words that mean something else beside others:
 * the "Writer" of a sportsbook takes bets, a "PLC Controller" is no accountant. Found by reading 3,000 live titles.
 */
import type { Field } from './types.ts';

const any = (...words: string[]): RegExp => new RegExp(`(?<![\\p{L}\\d])(?:${words.join('|')})(?![\\p{L}\\d])`, 'iu');

const BUILT = '(?:structures|structural|water resources|(?<!page )construction|preconstruction|substation|transmission|plant|weld|electrical|mechanical|manufacturing|flight sciences|certification|hydrogen|chemicals|machining|generator|mining|materials test|ti-cast|fpga|regional market|project|program(?! enablement)|geotechnical|civil)';

export const LAST_LOOK: Partial<Record<Field, Array<[Field, RegExp]>>> = {
  admin: [
    ['legal', any(String.raw`case coordinator \(paralegal\)`)],
    ['it', any(String.raw`(?:sharepoint|storage|kubernetes|teamcenter|plm|cogito|client system|is district)\b.*?\badmin(?:istrator)?`, 'it assistant')],
    ['people', any(String.raw`coordinator, (?:people|recruiting|labor relations)`, String.raw`(?:people|hris|personnel|employee development) coordinator`, 'human resource assistant', 'personnel assistant')],
    ['marketing', any(String.raw`coordinator, (?:social media|influencer|integrated marketing)`, '(?:ugc|pr) coordinator', 'philanthropy assistant', 'gift and donor')],
    ['finance', any('assistant treasurer', 'account assistant', 'trust assistant', 'stock plan administrator', 'invoice coordinator', 'reconciliation clerk', 'assistant, accounting', 'coordinator, finance')],
    ['qa', any(String.raw`(?:quality(?: control)?|qc) (?:coordinator|clerk)`, 'metrology coordinator')],
    ['education', any('assistant - early childhood', 'aftercare coordinator', 'course assistant', 'library clerk', 'media center assistant', String.raw`(?:academic (?:success|resource)|student (?:success|engagement|affairs)) coordinator`, 'varsity', 'coaches')],
    ['healthcare', any(
      String.raw`(?:nurses?|nursey|nutrition(?:al)?|sterile processing|pathology|clinic|imaging services|neurodiagnostic|ot|podiatry|ect|medication administration|residential|resident) assistant(?! property| department)`, 'assistant residential director',
      'sterile processing (?:charge )?coordinator', 'medication (?:history|administration)', 'medication access', 'vaccine coordinator', 'pharm clerk', 'diet clerk', 'ward clerk', 'coordinator-health unit', 'ventricular assist',
      String.raw`(?:intensive )?case (?:manage(?:r|ment)|coordinator)(?! and workplace)`, 'intensive support coordinator', 'care navigator', 'milieu', 'bereavement', 'palliative', 'peer support', 'recovery support specialist', 'sexual assault response', 'housing first', 'housing navigator', 'brain injury', 'supervisor residential', 'assistant counselors?', 'treatment coordinator', 'phlebotomist', 'house supervisor',
    )],
    ['trades', any('(?:press|packaging) assistant', 'extraction production assistant', 'wood shop', 'assistant (?:greenhouse )?grower', 'assistant service advisor', 'service advisor assistant', '(?:freight|inbound|distribution|stores) clerk', 'clerk, stockroom', 'linen services')],
    ['operations', any('cycle count', 'material control coordinator')],
    ['hospitality', any(
      'room service order taker', 'ice cream', 'countroom', 'soft count', 'mutuel clerk', 'ecart clerk', 'brew clerk', 'kennel assistant', '(?:fitness|boxing|recreation|thrift store|selling and service|player) assistant', 'executive steward', 'hospitality coordinator',
      String.raw`(?:fitness|pilates|aquatics?|group exercise|group fitness|personal trainer|birthday party/events|recreation|competitive tennis) coordinator`, 'coordinator of recreation',
    )],
    ['trades', any(String.raw`(?:packaging|shipping|rigging|sub-?assembly|restoration) team coordinator`, String.raw`team coordinator\b.*\b(?:assembly|epoxy|p[1-4])`)],
    ['hospitality', any('cafeteria coordinator', 'cafe concierge', 'associate team leader')],
    ['education', any('child development center')],
  ],
  data: [
    ['engineering', any('finite element', 'vibration analyst', 'thermal (?:modeling )?analyst')],
  ],
  design: [
    ['engineering', any(String.raw`(?:natural gas|water|highway|roadway|bridge|structural) design(?: \w+)? manager`, 'manager, highway design', 'pic design', 'pwb', 'digital design (?:and|&) sign')],
    ['sales', any('sales comp', 'salesperson', 'design account executive')],
    ['admin', any('executive business partner')],
    ['science', any('biotherapeutics')],
    ['security', any('cybersecurity')],
    ['science', any('sgrna')],
    ['marketing', any(String.raw`directors? of development`)],
    // Robots' motion, not moving pictures.
    ['software', any(String.raw`motion plan\w*`, 'software engineering', String.raw`(?:ui|ux|ui[ /]ux|ux[ /]ui|front ?end)\b(?!.*\bdesign\b).{0,30}\b(?:engineer|developer|engineering lead)s?`)],
    ['engineering', any(String.raw`(?:pcb|fpga|rf|emc|photonic|circuit|electronic(?: systems?)?|wiring|wire|low observables|structures|traffic engineering|motion systems)\b.{0,30}\b(?:design|designer|engineer)\w*`, String.raw`design (?:release|reliability|verific?tion) engineer`)],
  ],
  education: [
    ['trades', any('maintenance coach', String.raw`process coach\W+tool`)],
    ['hospitality', any(String.raw`(?:food city|clerk)\b.*\balma school`, 'hiit instructor', String.raw`department manager \(coach\)`)],
    ['engineering', any('ecad librarian')],
    ['sales', any('education gtm', 'regional vice president, .*education')],
    ['data', any('ai tutor')],
    ['healthcare', any(String.raw`(?:care|chronic care management|community living skills|family support) (?:\(\w+\) )?(?:care )?coach`, '(?<!kids )care facilitator', 'direct support professional', 'aprn')],
    ['trades', any(String.raw`greenhouse (?:and|&) nursery`)],
    ['hospitality', any(String.raw`stocking \d coach`)],
    ['sales', any('sales acceleration')],
  ],
  engineering: [
    // A box with chips in it is engineering; what runs on it is software.
    ['software', new RegExp(String.raw`^(?!.*\b(?:hardware|silicon|high-speed|systems integrations|electrical|mechanical|satellites?|asic|fpga|rack|wafer|avionics|power|starship|starlink|manufacturing|physical|pilot|autonomy|vehicle|plant)\b)(?=.*\b(?:engineer\w*|architect\w*|developer)\b).*\b(?:dataops|mainframe|cloud (?:systems?|infra\w*|validation|resilience|adoption)|platform engineering|integrations engineer|integrations? architect|cloverleaf|openlink|langfuse|onestream|salesforce|workday|servicenow|epic community|enterprise erp|enterprise architecture|llm|compiler|technology architect|it architect|ai systems?|ai architecture|agentic|digital banking|data platforms|dw architect|adtech|legal technology|core infrastructure engineering|customer reliability|data reliability)\b`, 'i')],
  ],
  finance: [
    // A device or a post that controls something, not the head of the books.
    ['engineering', any('plc')],
    ['trades', any('maintenance controller', 'conveyor controller', String.raw`numerical control\w* programmer`, 'plant operator', 'equipment servicer')],
    ['operations', any('mrp controller', 'asset management and inventory control')],
    ['hospitality', any('rooms controller', 'stock controller')],
    ['healthcare', any('drug and alcohol', 'biomedical asset')],
    ['security', any('intelligence collection', 'humint')],
    ['it', any(String.raw`(?:it|hardware|a/v|audio visual) asset management`)],
  ],
  healthcare: [
    ['trades', any('milk hauler', 'floor care (?:manager|person)', 'cast house', 'site material leader', 'materials management dispenser', 'ndt')],
    ['finance', any('(?:collections|subrogation) recovery', 'investment counselor', 'invoice coder', '(?:business|commercial) banking', 'fx sales')],
    ['engineering', any('(?:principal|senior|project),? architect', 'architect - healthcare', 'imaging systems')],
    ['product', any('healthcare project manager')],
    ['operations', any('business crisis management')],
    ['admin', any('household manager', 'home manager with meal prep')],
    ['marketing', any('media trafficking')],
    ['education', any('ch+ild care assistant director', String.raw`counselor \(elementary\)`)],
    ['science', any('industrial hygienist')],
    ['hospitality', any('conference services attendant', '(?:club|premium) services? attendant', 'rest area attendant')],
    ['education', any('preschool aide')],
  ],
  it: [
    ['marketing', any('demand generation')],
  ],
  marketing: [
    ['education', any('instructor')],
    ['hospitality', any('(?:keno|ticket|sports|sportsbook|specialty order) writer')],
    ['trades', any(String.raw`(?:service|service advisor|condition)[ /]+writer`)],
    ['operations', any('customs entry writer', 'equipment lifecycle')],
    ['engineering', any(String.raw`(?:data ?center lifecycle|rf communications|communications field) engineer`, String.raw`communications systems? (?:technician|requirements)`)],
    ['it', any(String.raw`unified communications (?:administrator|engineer)`)],
    ['finance', any('accounting manager')],
  ],
  people: [
    ['healthcare', any('medication aide')],
    ['education', any('basketball trainer')],
    ['hospitality', any('pilates trainer')],
    ['healthcare', any('residential trainer', 'athletic training residency')],
  ],
  qa: [
    ['healthcare', any('point of care testing', String.raw`pre-test \(photographer`, 'pharmacy technician', 'pharmacy compounding')],
    ['engineering', any('flight test lead', 'substation testing')],
    ['healthcare', any(String.raw`(?:qa|quality) coding`, 'coding (?:auditor|quality)', String.raw`(?:pre-?admissions?|pre-?admit) testing`, String.raw`(?:neuro)?psychologist`, String.raw`phlebotomist`, 'drug testing')],
    ['finance', any('stress testing')],
    ['education', any('school testing', 'testing center', 'retiree-access testing')],
  ],
  science: [
    ['data', new RegExp(String.raw`^(?!.*\b(?:life sciences|tissue|materials|chemistry|biology)\b).*\b(?:ai (?:research )?scientist|applied (?:ai )?(?:scientist|researcher))\b`, 'i')],
    ['finance', any('member remediation', 'payment (?:&|and) research')],
    ['marketing', any('sampling (?:&|and) activation', 'audience strategy')],
    ['sales', any('protein specialist', 'property senior broker')],
    ['operations', any('strategic sourcing', 'supply management')],
    ['security', any('cybersecurity research')],
    ['healthcare', any('cytotechnologist', 'phlebotomy', 'point of care', '(?:radiation|imaging|medical) physicist', String.raw`physicist .*\b(?:radiation oncology|radiological)`, String.raw`post-doctoral fellow \(clinical`, 'clinical psychologist')],
    // Laboratories that test patients.
    ['healthcare', any('med(?:ical)? lab', 'lab med tech', 'mls', 'mlt', String.raw`cardiac (?:lab|catheterization)`, String.raw`cath(?:eterization)? lab`, 'phlebotomist', 'outpatient lab', 'hospital lab', 'mohs lab', String.raw`clinical lab(?:oratory)?`, 'clia', 'blood bank', 'lab support services', 'pre-analytical', 'specimen technician', '(?<!scientist \\W )histology', 'anatomic pathology', 'mayo clinic laboratories', 'clinical trials rn', String.raw`psychology postdoctoral`)],
    ['finance', any('equity (?:research|alpha)')],
    // The engineers who train AI models stand with machine learning.
    ['data', new RegExp(String.raw`\bresearch engineer(?:ing)?\b.*\b(?:ai|ml|nlp|speech|asr|models?|(?:post|pre)-?training|reinforcement|rl|evals?|evaluations?|agents?|agentic|inference|fine-?tuning|human-ai|moe|synthetic data|world models)\b|\b(?:ai|ml|nlp) research engineer\b`, 'i')],
  ],
  security: [
    ['marketing', any('competitive intelligence')],
    ['sales', any('sales representative', 'selling commercial')],
    ['finance', any('underwriter')],
  ],
  software: [
    // Who leads engineers of buildings, machines and rockets.
    ['engineering', any(String.raw`${BUILT}\b.*\bengineering manager`, String.raw`engineering manager\b.*\b${BUILT}`)],
  ],
  support: [
    ['trades', any('tool maker', 'production support associate')],
    ['healthcare', any('perioperative support', 'unit support associate')],
    ['healthcare', any('resident support', 'behavioral support', String.raw`community (?:living|support)`, 'individualized home support', 'post-adopt support', 'day program support', 'veteran directed care', 'teen support', 'client support staff', 'supportive services', 'transplant services', 'crisis', 'dsp', 'flexible support staff')],
    ['hospitality', any('taproom', 'room service')],
    ['education', any('(?:instructional|literacy|camper|academic) support')],
    ['trades', any('electrician', 'refractory')],
  ],
  trades: [
    ['it', any('application packager')],
    ['product', any('product manager, custodian')],
    ['finance', any('mortgage production')],
    ['marketing', any('master control operator', 'remote & studio')],
    ['design', any('production artist', 'production modeler')],
    ['software', any('warehouse management consultant')],
    ['support', any('operator[ -]+pbx', 'pbx operator')],
    ['security', any('public safety command center')],
    ['healthcare', any('rehab service manager')],
    ['it', any('it hardware repair', 'it field tech', String.raw`i\.t\. services`, 'field services it', String.raw`it systems (?:&|and) end-user`)],
    ['marketing', any('camera operator', 'creative services director')],
  ],
  hospitality: [
    ['trades', any('install helper', 'pile driving', 'tree care', 'drywall', 'tube shop', 'stockroom supervisor', 'tool crib', 'convenience site worker')],
    ['it', any('noc shift supervisor')],
    ['operations', any('traffic management center')],
    ['security', any('shift lead officer', String.raw`shift supervisor\W+(?:un)?armed`)],
    ['finance', any('managed accounts', 'ap/ar', 'escheatment', 'retail banking')],
    ['marketing', any('food columnist', 'host producer')],
    ['product', any('ai server')],
    ['data', any('merchandising science')],
    ['engineering', any('cruise missile', 'building enclosure')],
    ['software', any('sap retail')],
  ],
  other: [
    ['healthcare', any(
      String.raw`(?:domestic|family|sexual|dating) (?:and sexual )?violence`, 'dv advocate', String.raw`p(?:sy|ys)chosocial`, 'targeted case management', String.raw`case man(?:a|e)?ge?r`, 'peer supervisor',
      String.raw`(?:residential|microshelter resident) (?:lead|support|services staff)`, 'residential services staff', 'house monitor', 'shelter staff', 'awake night', 'unit associate', 'wic director', 'coordinated entry', String.raw`co-responder`,
    )],
    ['education', any('sped', 'child development center', 'preschool', 'pre-k', String.raw`(?:hs|ms) (?:asst|head|assistant)\b.{0,12}`, 'lunch monitor', 'noon hour monitor')],
    ['finance', any(String.raw`(?:universal )?branch (?:ambassador|leader|representative)`, 'universal branch', 'itm representative', 'settlement negotiator')],
    ['legal', any(String.raw`partner - (?:appellate|litigation|labor|employment|corporate|tax|real estate)`)],
    ['hospitality', any(
      'bussing', 'buffet', String.raw`wait ?person`, 'garde manger', String.raw`caf[eé]`, String.raw`food ?service prep`, 'steakhouse', String.raw`lobby \w+ representative`,
      'bingo', 'cage', 'count team', 'drop count', 'drop representative', 'casino services', 'pit supervisor', 'rides? supervisor', 'coaster crew', 'deck crew', 'escape room', 'birthday party', 'costume character', 'mascot ambassador',
      String.raw`(?:gas|pump|carwash|vending|vending machine|hall|snow tubing|character|deck|casino|pool|lounge|aquatic|child play|experience) attendant`, 'attendant-pool', String.raw`(?:bike|climbing|adventure lead) guide`,
      String.raw`(?:early morning |overnight )?stocking(?: associate)?`, 'stockroom', String.raw`stock ?person`, String.raw`sales ?floor associate`, 'backroom associate', 'visual associate', 'cashwrap', 'markdown associate', 'key (?:carrier|holder)', String.raw`customer load ?out`,
      'custom framing', 'framing team', 'hairsylist', 'cosmoprof', String.raw`supervisor - (?:nike|converse)`, "men['’]?s grooming",
    )],
    ['trades', any(
      'lumper', 'roll tender', String.raw`picking (?:specialist|associate)`, 'pulp handler', 'furniture handler', 'batching bulk handler', 'package recovery', 'repack associate', 'mold builder', 'shipwright', 'sider', 'storeroom', 'excavation', 'quarry',
      String.raw`(?:precast|field) patcher`, 'grounds supervisor', String.raw`carpentry ?technician`, String.raw`project superintend[ae]nt`, 'converter builder', 'lamination', String.raw`ops supervisor - hub`, 'package center supervisor', 'track worker', 'dryer vent', 'additive tech', 'baler', 'short runner', 'materials handler', 'spray lead',
    )],
    ['trades', /^\W*handler\b/i],
  ],
};
