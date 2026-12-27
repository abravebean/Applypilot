import { LAST_LOOK } from './last-look.ts';
import { drawnLines } from './title.ts';
import type { Field, Level, Workplace } from './types.ts';
import { statesIn } from '@applypilot/core/config/places.ts';
import { mayMatch, says } from '@applypilot/core/discovery/quick.ts';

export { countryOf, statesIn } from '@applypilot/core/config/places.ts';

/**
 * Job function from the title, first match wins. Order matters: "QA Engineer" is QA before it is software,
 * "Nurse Manager" is healthcare before it is a manager, "Sales Engineer" is sales before engineering.
 */
const FIELD_RULES: Array<[Field, RegExp]> = [
  // Seen among random rows of the live list.
  ['trades', /\b(pipeline|gas control(ler)?|lift[- ]?gate|container|dumpster|roll[- ]?off) (controller|delivery|operator|driver)s?\b/i],
  ['trades', /\bcnc programmers?\b|\bkitchen suppression\b/i],
  ['marketing', /\b(tv|radio) programmers?\b/i],
  ['education', /\bcredit recovery (mentor|teacher|tutor|instructor)s?\b/i],
  ['hospitality', /^to[- ]go\b/i],
  ['healthcare', /\bexercise physiologists?\b|\bx-?ray assistant\b|\bresident care director\b|^(certified |surgical )?first assistant\b(?! (?:store|manager|general|coach|director|principal|chief|engineer|camera))|\bprogram director\b.*\brehab/i],
  ['healthcare', /\b(?<!extended )(adult )?day (program|habilitation|hab) (specialist|coordinator|instructor|manager|supervisor|assistant|aide|counselor|staff)\b/i],
  ['sales', /\bclient value partner\b/i],
  ['education', /\b(student\b.*\bteaching assistant|teaching assistant)s?\b/i],
  ['marketing', /\bfilmmakers?\b/i],
  // Seen among random rows of the live list (DECISIONS 233).
  ['trades', /^(?!.*\bsales\b).*\b(fabricator|welder)s?\b|\b(electrical|electronics|electro-?mechanical) assemblers?\b|\b(poultry|livestock|animal|swine|hog|cattle|equine) caretakers?\b/i],
  ['education', /^(?!.*(medic|surg|nurs|clinic|physician|oncolog|patholog|psychiatr|pediatr|cardi|radiolog|neurolog|dermatolog|anesthes|obstetr|gynecolog|orthop|urolog|ophthalm|hospital|surger|dent\b|dental|dentist|pharm|therap|veterinar|-np\b|\bsom\b)).*\bprofessor\b|\b(school|grades? k?\s?-?\d+(\s?-\s?\d+)?|guidance) counselors?\b/i],
  ['legal', /\blitigation support\b/i],
  ['healthcare', /\b(triage technician|technologist\W+(mri|ct|x-?ray|ultrasound|mammo\w*|nuclear)|specimen (technician|processor)|youth peer support)\b/i],
  ['trades', /\b(field laborers?|driller|groundsman|grounds ?keeper|trades tech(nician)?)\b/i],
  ['sales', /\boutside sales\b/i],
  ['support', /\b((311|911)? ?call cent(er|re) analyst|consumer support|portal services rep(resentative)?)\b/i],
  // Read on the first rows of common searches (DECISIONS 231): the job named by the words around "technician", "designer" or "clerk".
  ['healthcare', /\b(ir (rad(iology)? )?tech(nologist|nician)?|interventional radiolog\w*|spd[- ](certified|tech\w*)|(drg|denials?|clinical documentation) (reviewer|specialist|auditor|validator)|(stroke|trauma|transplant) (unit )?(program )?(director|manager|coordinator))\b/i],
  ['operations', /^(?!.*\b(instructor|sales|engineer)\b).*\bair traffic\b/i],
  ['engineering', /\b(substation( physical)?|physical design|civil\/structural|instrument(ation)?( and control system)?|control systems?|cad|pcb|circuit|tool|mold|truss|fire (sprinkler|alarm|protection)|low voltage|power|pipeline|utility|telecom|osp|fiber) (senior )?designer\b|\bdesigner\b.*\b(civil|structural|substation|mep|hvac|electrical|mechanical)\b/i],
  ['trades', /\b(service (line|lane) technician|automotive technology specialist|sandblaster|anodiz\w*)\b/i],
  ['hospitality', /\b(bakery\/baker\W?clerk|(bel air|raley'?s|safeway|supermarket) clerk)\b/i],
  ['people', /\b(educator|teacher|nurse|physician|driver) recruit(ment|ing)\b/i],
  ['sales', /\b(lead generation|client management|dealership manager)\b/i],
  // Read by eye from every category's most common titles (DECISIONS 231): one word of these claimed the job for the wrong category.
  ['legal', /\bsocial security\b.*\b(attorney|paralegal|advocate)\b|\b(attorney|paralegal)\b.*\bsocial security\b|\b(pre-?suit|litigation) (secretary|assistant)\b|\blegal (executive |administrative )?assistant\b/i],
  ['engineering', /\bdesign (assurance|(and|&) release|engineering)\b|\b(mechanical|electrical|industrial controls|process|power|substation|rfic?|analog|asic|layout|tooling|harness|piping|hvac|mep) design(er)?( (engineer|intern|specialist|lead|manager))?\b|\b(?<!\b(business|instructional|learning|service|brand|training) )(natural gas|gas|distribution|transmission|layout|rfic|tooling|process|systems?|electronics|spaceport|transportation engineer\/|osp field) designer\b|\bdesigner\/ ?(cad|drafter)|\bthermal analyst\b|\b(bim|mep|gis) (coordinator|assistant)\b(?! superintendent)|\bthermal engineer/i],
  ['it', /\b(network designer|network (technician|tech|analyst)|noc (analyst|technician|engineer)|it coordinator|(epic|cerner|application(s)?( support)?|it systems?) (certified )?((application|system)s? )?analyst|voice (&|and) data technician)\b/i],
  ['people', /\b(design|technical|product|business|gtm|engineering|sales|nurse|physician|clinical|research|driver) recruit(er|ing|ment)\b|\b(technical|gtm|leadership|executive|recruiting) sourcer\b|\bonboarding coordinator\b/i],
  ['healthcare', /\b(board certified behaviou?r(al)? analyst|(monitor|acute care|rehab(ilitation)?|registered beh?g?aviou?ral|telemetry) tech(nician)?|(care management|clinic|wound( care)?( program)?|care transitions?|practice|admissions? nurse) coordinator|(ophthalmic|pathologists?'?|operating room|surgical|(?<!\b(child|chhild|school|kids?|shop|day) )care|care provider|pre-?analytical|recovery|personal support) assistant|procedural scheduler|recovery coach|job coach|quality (assurance|improvement|management) (rn|nurse)|lab service tech\w*)\b/i],
  ['hospitality', /\b(e-?commerce|fuel center|grocery|grocery nite|customer (svc|service)|cheese shop|apparel|home hardlines|dairy|meat|deli|bakery|produce|store|front end|price integrity)\/ ?(lead |head |dept |price integrity )?clerk|\b(nob hill|grocery general duty|head|courtesy|seafood) clerk\b|\bdrive up (and|&) go\b|\bdining services?\b|\bculinary assistant\b|\b(gym|dispensary) manager\b|\bspa coordinator\b|\bgolf professional\b|\blicensed cosmetologist\b/i],
  ['trades', /\benvironmental (svcs?|services?) (aide|worker|attendant|tech\w*)\b|\benvironmental (aide|attendant)\b|\b(parts|lot|driller'?s?|shipping|warehouse) assistants?\b|\b(shipping( (&|and) receiving)?|lot|parts|installation) coordinator\b|\b(hvac(\/?r)?( filter)?|elevator|tower|fire suppression|draft beer( line)?|engine workshop|machining|lot|power generation|fire sprinkler) tech(nician)?s?\b|\b(electronic )?security installer\b|\btermite inspector\b|\b(structural|aerospace|pipe|combo|tig|mig) welder\b|\bschool cleaner\b/i],
  ['security', /\b((incident response|computer network defen[sc]e|(target )?digital network( exploitation)?|all[- ]source|counter ?intelligence|sigint|geoint|signals|(?<!\b(market|business|competitive|competitor|sales|media|customer|consumer|revenue|deal) )intelligence|open source intelligence|collateral intelligence)) analyst\b|\b(isso|issm)\b|\bidentity (and|&) access management\b/i],
  ['finance', /\b(cost|collateral|commissions?|capital markets|financial (operations|reporting|management|systems)|investment (operations|banking)|deal operations|revenue|treasury management solutions) analyst\b|\banalyst,? (strategic finance|fp&a)\b|\binvestment banking\b|\bcash applications?\b|\bescrow assistant\b/i],
  ['operations', /\b(inventory( control)?|materials? control|bom|sourcing|procurement|supply chain|logistics) analyst\b|\b(hse|ehs|eh&s|(?<!\bpatient )safety) coordinator\b|\bintegrated master schedul\w*/i],
  ['legal', /\b(privacy|policy|legal operations) analyst\b/i],
  ['software', /\b(programmer analyst|ai architect|ai ops engineer|database engineer|engineer,? software|software systems engineer|(sap|oracle|salesforce|workday|servicenow) (\w+ ){0,3}(architect|developer))\b/i],
  ['design', /\buser( experience)? researcher\b/i],
  ['marketing', /\bmedia buyer\b|\bdigital advertising\b/i],
  ['admin', /\b(senior |sr\.? )?(administrative|executive( support)?) assistant\b/i],
  ['education', /\b(library|graduate|teen|camp|child ?care) (assistant|coordinator|director)\b/i],
  ['sales', /\b(fitness|smart home) consultant\b|\bautomotive product specialist\b|\bdesign[- ]build( construction)? sales\b|\brevenue operations\b(?!.*\banalyst\b)|\btelemarket\w*/i],
  // Titles one word of which belongs to another field: a night auditor runs a hotel's front desk, a sales counselor sells.
  ['hospitality', /\bnight audit(or)?s?\b/i],
  ['sales', /\bsales counselors?\b/i],
  ['education', /\b((admissions?|enrollment|financial aid|(after[- ]?|before[- ]?)?school|(summer |day |overnight |senior |specialty )*camp|summer program) counselors?)\b/i],
  ['finance', /\bfinancial counselors?\b/i],
  // Read on the first page of each category: one word of the title claimed the job for the wrong one.
  ['trades', /\bcdl(-| )?a?\b.*\bdriver|\bdriver\b.*\bcdl\b|\b(delivery|truck|route|van|courier) driver\b/i],
  ['hospitality', /\b((deli|bakery|grocery|seafood|produce|courtesy|meat|floral|dairy|clothing|store|night stock|liquor|dietary|cafeteria|rooms? control)( night| service)?[ /]+clerks?|(bell|front desk) captain|(dairy|grocery|produce|deli|bakery|meat|jewelry) (asst\.? |assistant )?manager|house ?keeping|laundry assistant|aquatics coordinator|front office manager)\b/i],
  ['healthcare', /\b((health )?unit (clerk|secretary|coordinator)|emergency services tech(nician)?|echocardiograph\w*|(blood|specimen|tissue) processing|histotech\w*|cytolog\w*|ophthalmolog\w*|gastroenterolog\w*|pulmonolog\w*|personal support (specialist|worker)|day hab\w*|memory (care|support)|practice administrator)\b/i],
  ['trades', /\b((automotive|auto|gm|ford|toyota|honda|subaru)( certified| skilled| journeyman| master)* technician|(shipping|receiving|warehouse|parts|tool crib)( (and|&) \w+)? clerk|service writer|building engineer|(powder coat|main|production) line technician|pest\b.*\btechnician|machinist|tradesperson|boat captain|garden center loader|floor tech|water utility (specialist|worker|operator)|builder helper)\b/i],
  ['it', /\b((service|help) ?desk|it support|desktop) (analyst|engineer)\b|\bit automation engineer\b|\b(exchange|office 365|m365|sharepoint|peoplesoft|kronos|ukg|tableau|power bi|hubspot|weblogic|citrix|vmware)( online| hcm)? administrator\b/i],
  ['software', /\b(ai|agentic|marketing|network|rpa|software)( (&|and))? automation engineer\b/i],
  ['engineering', /\b(design verification|asic|rtl|fpga|soc (design|verification|architect|micro))\b(?!.*\bsales\b)|\b(electrical|mechanical|civil|structural|piping|plumbing|hvac|mep|substation|roadway|transmission|bim|rtl) designer\b/i],
  ['finance', /\b(accounts? (payable|receivable)|collections) analyst|\banalyst,? accounts? (payable|receivable)\b|\basset management\b(?!.*\b(it|software|digital)\b)/i],
  ['people', /\bhris analyst\b/i],
  // "QA" in a restaurant checks plates on their way out.
  ['hospitality', /\b(qa|quality assurance)\W+(expo|expedit[eo]r)s?\b|\b(expo|expedit[eo]r)\W+(qa|quality assurance)\b|\b(food|kitchen) (expo|expedit[eo]r)s?\b/i],
  // An analyst of quality tests and checks; the word "analyst" alone would make it a data job. Data, clinical and coding quality stay with their own work.
  ['qa', /\bqc analyst\b|(?<!\b(data|clinical|health ?care|medical|coding|water|air|credit|nurse|nursing) )\bquality( (control|assurance|review|improvement|and testing))? analysts?\b|\b(uat|user acceptance) (analyst|tester|lead)\b/i],
  ['support', /\bcustomer support analyst\b/i],
  ['education', /\b(montessori guide|learning specialist|after[- ]?(school|care) (assistant|worker|leader)|testing monitor|proctor)\b/i],
  ['finance', /\bpartnership\b.*\btax\b|\btax\b.*\bpartnerships?\b/i],
  ['healthcare', /\bhistolog\w* (assistant|aide)\b|\bx-?ray machine operator\b/i],
  ['education', /\binstructional (aide|assistant)s?\b/i],
  ['sales', /\bclient development\b/i],
  ['trades', /\b(pdr|paintless dent \w+) tech(nician)?s?\b/i],
  ['healthcare', /\b(clinical )?testing psychologist|\bpsychologist\b/i],
  ['sales', /\b(physician|clinical|provider|health ?care|hospital|medical) partnerships?( development)? (manager|director|lead|specialist|representative|associate)\b/i],
  ['marketing', /\b(industry|product|field|partner|channel|content|growth|brand|vertical|segment) marketing\b/i],
  ['people', /\b(hr|human resources) (program|compliance|generalist|manager|business partner|coordinator|specialist)\b/i],
  ['data', /\bbiostatistic\w*/i],
  ['design', /\bcreative manager\b/i],
  ['hospitality', /(?<!\b(digital|e-?commerce|online|site) )\bmerchandisers?\b/i],
  ['trades', /\b(pool|route) (cleaning|cleaner|technician)\b|\b(maryland|pennsylvania|pa|virginia|texas|new york|nys) state inspect(or|ion)\b|\b(emissions?|smog) (tester|technician|inspector)\b/i],
  ['operations', /\b(assistant|floating|traveling|regional|area|hoa|on-?site|(multi|dual)[- ]?site) community managers?\b/i],
  ['it', /\bservers? (room )?administrators?\b/i],
  ['software', /^(?!.*\btest).*\b((platform|infrastructure|cloud) automation engineer|front end (engineer|architect))\b/i],
  ['healthcare', /\b((medication|telemetry|animal care) (tech(nician)?|assistant|aide)|((care|resident|patient|client) )*care coordinator|ambulance care assistant|resident care (assistant|aide|associate|coordinator)|(life enrichment|activit(y|ies)) (assistant|aide|coordinator|director))s?\b/i],
  ['trades', /\b(floor|(automotive |auto )?(used cars?|express|master)|diesel mechanic|mechanic\/|field services) (service )?tech(nician)?s?\b|\bdiesel mechanic\b|\bmechanical assembler\b/i],
  // Titles whose words would otherwise be claimed by a rule further down.
  // Technicians and analysts by what they work on; the words alone would make them engineers and data people.
  ['healthcare', /\b(behaviou?r(al)?|aba|autism|ophthalmic|dialysis|h(a)?emodialysis|sterile processing|central service|endoscopy|eeg|ekg|ecg|emg|mri|ct|cat scan|pet|x-?ray|imaging|ultrasound|mammograph\w*|nuclear medicine|cath lab|cardiac|cardiovascular|vascular|sleep|polysomnograph\w*|histolog\w*|histo|hearing|audiology|anesthesia|operating room|emergency (room|department)|ortho(paedic|pedic|dontic)?|phototherapy|diet|recovery|allergy|infusion|ivf|embryology|blood bank|donor) (lab )?tech(nician|nologist)?s?\b|\boptician\b/i],
  ['hospitality', /\b(nail|lash|brow|wax|spa|salon|beauty) tech(nician)?s?\b|\bsalon (leader|manager|coordinator|receptionist)s?\b/i],
  ['it', /\b((it|help ?desk|desktop|computer|data cent(er|re)) (support )?tech(nician)?s?|data cent(er|re) (operations|operator|engineer))\b/i],
  ['qa', /\bquality( control)? tech(nician)?s?\b/i],
  ['trades', /\b(heavy equipment|field|shop|yard|door|garage|low voltage|body|dent|generator|cleaning|restoration|mitigation|lawn( care)?|mobile|paint|roof|fire alarm|residential|construction|rv|termite|pest|grounds|irrigation|landscape|refrigeration|plumbing|drain|warehouse|facilit(y|ies)|sanitation|waste|solar|delivery|appliance|cable|fiber( optic)?|forklift|hgv|vehicle|aircraft|a&p|cultivation|harvest|fabrication|sheet metal|windshield|glass|equipment|make ready|packaging|install(ation)?|repair|assembly|assembler|production|manufacturing|plant|tool(ing)?|weld(ing)?|composites?|deburr) (service |repair |install(ation)? |assembler )?tech(nician)?s?\b(?! support)/i],
  ['finance', /\b(financial( planning)?( (&|and) analysis)?|finance|fp&a|credit|tax|treasury|accounting|investment|pricing|underwriting|payroll|billing|claims|equity research|loan|mortgage) analysts?\b/i],
  ['people', /\b(compensation|benefits|hr|human resources|people|talent) analysts?\b/i],
  ['legal', /\b(legal|compliance|contracts?|regulatory) analysts?\b/i],
  ['software', /\b(site reliability|(solutions?|software|cloud|enterprise|technical|application|platform) architect|react( native)? (engineer|developer))\b/i],
  ['security', /\bpen(etration)? test/i],
  ['software', /\bsmart contracts?\b/i],
  ['trades', /\b(environmental services|evs) (&.*)?(tech(nician)?|aide|attendant|worker|associate|assistant|housekeeper)s?\b/i],
  ['admin', /\bdata entry\b/i],
  ['trades', /\bbus driver\b/i],
  ['education', /\btest prep\w*\b/i],
  ['healthcare', /^(?!.*\bsales\b).*\b(behaviou?r analyst|bcba|speech(-| )language|(speech|occupational|physical) therap\w*|dentist|psychotherap\w*|mental health|audiolog\w*|dermatolog\w*|gynecolog\w*|obstetric\w*|pediatric\w*|endocrinolog\w*|cardiolog\w*|neurolog\w*|direct support professional|community health worker|endodont\w*|fnp|auxiliaire de vie|aide aux personnes|personal care (aide|specialist|assistant)|home care aide|advanced practice provider|hearing instrument)\b/i],
  ['trades', /^(?!.*\bsales\b).*\b((automotive|auto|service|diesel|tire) technician|material handler|mover|groundskeeper|handyman|roof(ers?|ing)|concrete|superintendent|foreman|estimator|production (supervisor|manager)|site manager|porter)\b/i],
  ['software', /\b(founding engineer|forward deployed engineer|ai engineer|ml engineer|mts|member of technical staff|full[- ]?stack)\b/i],
  ['engineering', /\b(mechanical|electrical|civil|structural|aerospace|manufacturing|hardware|optical|avionics|propulsion|fluids?|thermal|rf|controls?|mechanisms|turbomachinery|flight dynamics|materials|process|chemical|industrial|reliability|systems) (design )?engineer/i],
  ['operations', /\b(ehs|environmental,? health|health and safety|safety manager)\b/i],
  ['science', /\b(post-?doc\w*|post doctoral)\b/i],
  ['support', /\b(product support|technical care|technical support|customer care)\b/i],
  ['software', /\b(member of technical staff|applications? development|ai coder|ai builder)\b/i],
  ['trades', /\bassembly (?:&|and) test technicians?\b/i],
  ['marketing', /\bgtm automation\b/i],
  ['qa', /\b(qa|quality assurance|test(er|ing)?|sdet|quality engineer(ing)?|automation engineer|verification engineer)\b/i],
  ['data', /\b(business intelligence|analytics|data (analyst|scientist|engineer|science))\b/i],
  ['security', /\b(security|cyber|infosec|soc analyst|penetration|appsec|threat|vulnerability|grc)\b/i],
  // The product is medical, financial or legal; the job is software (or selling it).
  ['software', /^(?!.*\b(machine learning|ml|ai)\b).*\bsoftware (engineer|developer)\b/i],
  ['sales', /\b(medical|pharma\w*|dental|surgical|clinical|health ?care)( \w+)? sales\b/i],
  ['healthcare', /\bsocial worker\b/i],
  ['healthcare', /\b(nurse|nursing|rn|lpn|lvn|cna|physician|doctor|md|np|pa-c|clinical|clinician|therap(y|ist)|pharmac(y|ist)|medical|patient|dental|hygienist|radiolog\w*|sonograph\w*|phlebotom\w*|surg(ical|eon|ery)|caregiver|health ?care|behavioral health|counselor|psychiatr\w*|psycholog\w*|dietitian|paramedic|emt|veterinar\w*|vet tech|optometr\w*|respiratory|anesthes\w*|midwi\w*|lab tech|medical assistant)\b/i],
  ['data', /\b(ai trainer|rater|annotat\w*|evaluation specialist|data(?! cent(er|re))|analytics|analyst|business intelligence|bi developer|machine learning|ml|ai engineer|ai researcher|scientist, (ml|ai)|statistic\w*|quant|actuar\w*)\b/i],
  ['healthcare', /\bhome health\b/i],
  ['engineering', /(?<!\b(ux|ui|web|product|software|visual|graphic) )\bdesign engineer\b/i],
  ['design', /\b(design(er)?|ux|ui|user research|researcher, ux|illustrat\w*|art director|creative director|animator|motion)\b/i],
  ['product', /\b(product manag\w*|product owner|program manag\w*|technical program|tpm|product lead|product operations|project manag\w*|scrum master)\b/i],
  ['sales', /\b(sales|account executive|account manag\w*|business development|bdr|sdr|partnerships?|solutions? (engineer|consultant)|pre-?sales|channel|territory|inside sales|real estate agent|leasing|renewals|client partner|account (director|supervisor)|relationship manager)\b/i],
  ['marketing', /\b(marketing|brand|content|copywrit\w*|seo|growth|communications|public relations|pr manager|social media|demand gen(eration)?|events? manager|lifecycle|community manager|editor|writer|journalist)\b/i],
  ['finance', /\b(trad(er|ing)|securities|finance|financial|accountant|accounting|account(s)? (payable|receivable)|controller|tax|audit(or)?|fp&a|treasury|payroll|bookkeep\w*|underwrit\w*|credit|loan|banker|investment|wealth|insurance|claims|billing|revenue)\b/i],
  ['legal', /\b(legal|counsel|attorney|lawyer|paralegal|compliance|privacy|regulatory|contracts|contract(?= (&|and) )|contract (manag\w*|admin\w*|specialist|analyst|negotiat\w*|officer|lead|director|counsel|review\w*|operations|compliance|closeout))\b/i],
  ['people', /\b(people business partner|staffing|recruit(er|ing)?|talent|human resources|(?<!\/ ?|\d\d ?|\bper )hr|people (partner|operations|ops)|(?<!\b(with|full|great|good) )benefits(?! (day|from|available|included|package))|compensation|learning and development|l&d)\b/i],
  ['education', /\b(teacher|teaching|tutor|instructor|professor|lecturer|curriculum|education|school|(assistant |vice |school )principal|faculty|coach|librarian|para ?educator)\b/i],
  ['support', /\b(customer (support|success|service|experience)|support (specialist|engineer|agent|representative)|help ?desk|call center|client (relations|retention|services?|success|experience|onboarding)|members? (services?|experience)|implementation (specialist|manager)|technical support|service desk)\b/i],
  ['it', /\b(database administrator|dba|salesforce admin(istrator)?|erp|it (specialist|support|manager|administrator|analyst)|systems? administrator|sysadmin|network (engineer|administrator)|desktop support|information technology|it operations)\b/i],
  ['software', /\b(software|developer|engineer(ing)? manager|frontend|front-end|backend|back-end|full[- ]?stack|devops|sre|site reliability|platform engineer|infrastructure engineer|cloud engineer|mobile engineer|ios|android|web developer|programmer|firmware|embedded)\b/i],
  ['science', /\b(scientist|research associate|chemist|biolog\w*|laborator\w*|lab |research(er)?|r&d|postdoc|physicist|geolog\w*)\b/i],
  ['engineering', /\b(engineer|engineering|mechanical|electrical|civil|hardware|manufacturing engineer|process engineer|chemical engineer|aerospace|structural|(?<!(hvac|maintenance|automotive|auto|diesel|service|field service|lube|tire|appliance|cable|pest control|pool) )technician|technologist|tech \d|inspector|drafter|architect)\b/i],
  ['trades', /\b(electrician|plumber|hvac|mechanic|welder|machinist|carpenter|maintenance|installer|driver|cdl|warehouse|forklift|assembler|production (worker|associate)|operator|construction|field service|lineman|laborer|janitor|custodian|landscap\w*)\b/i],
  ['hospitality', /\b(dishwasher|(team|crew) member|stylist|budtender|restaurant|chef|cook|barista|server|bartender|host(ess)?|hotel|housekeep\w*|front desk|food|kitchen|catering|retail|store (manager|associate)|cashier|sales associate|merchandis\w*|guest)\b/i],
  ['operations', /\b(operations|property manager|sourcing|supply manager|dispatcher|supply chain|logistics|procurement|purchasing|buyer|inventory|fulfillment|planner|planning|dispatch|fleet|facilities|strategy|business operations|chief of staff|consultant)\b/i],
  ['admin', /\b(administrative|admin|assistant|receptionist|office manager|coordinator|clerk|secretary|data entry|executive assistant|scheduler)\b/i],
];

/**
 * Asked only when no rule above knows the title, so a line here can never move a job out of a field it was in.
 * Common titles from the Reading report's list of jobs filed under Other.
 */
const LAST_RULES: Array<[Field, RegExp]> = [
  ['security', /\bcriminal investigator\b/i],
  ['finance', /(?<!(?:quality|mission|product|software|revenue|safety|information|compliance|design|flight|care) )\bassurance (intern(ship)?|associate|staff|senior|manager)\b/i],
  ['operations', /\bcommodity management\b/i],
  ['trades', /\b(detail associate|drywallers?|miners?|order pullers?|make[- ]ready|snow remov\w*|(spray|heavy) equipment repair\w*|printing associate|[abc][- ]level tech(nician)?)\b/i],
  ['hospitality', /\b(wireless specialist|dietary (aid|worker)|dept leader|(cheese|home|floral|grocery|produce|meat|deli|bakery) department leader|night crew (supervisor|manager)|(fresh cut|driveup & go) (lead|supervisor))\b/i],
  ['admin', /\b(document(ation)? (specialist|processor|coordinator)|(case |client |transaction )?processing specialist|registration rep(resentative)?)\b/i],
  ['engineering', /\bmetallurg\w*/i],
  ['legal', /\b(personal injury|litigation) case manager\b|\b\dl summer associate\b|\blitigation (associate|specialist)\b|\bpatent\b|\blaw (student|clerk)\b|\bintellectual property\b/i],
  ['security', /\b(cybersecurity|private investigator|(executive|close) protection|access control|(asset|loss) prevention|campus safety)\b/i],
  ['healthcare', /\b(case manager|intervention(al)? specialist|behaviou?ral interventionist|child welfare|child autism|community support worker|bcba|direct care|athletic trainer|optician|peer (navigator|specialist|support)|health information specialist|aide [àa] domicile|ergotherapeut\w*|clinic manager|practice manager|intake specialist)\b/i],
  ['education', /\b(educators?|educational|child ?care|nanny|substitute|head start|early years|admissions|academic (advisor|director|coordinator)|registrar|(summer|day) camp|camp (counselor|staff|director)|after[- ]?school|adjunct|student (affairs|life|success))\b/i],
  ['healthcare', /\b(rbt|aba career|hha|pca|dsp|lcsw|lmft|lpc|qmhp|pmhnp|assistants?e? de vie|crna|clinic director|behaviou?ral aide|ihss|chaplain|hospice|urolog\w*|rheumatolog\w*|h(a)?ematolog\w*|oncolog\w*|periodontist|orthodontist|podiatrist|physiatrist|neuropsycholog\w*|psychometrist|perfusionist|orthotist|prosthetist|chiropract\w*|doula|physiologist|physiotherap\w*|(general|advanced|nurse) practitioner|(medication|laundry and care) aide|care (navigator|manager|specialist|worker|transition navigator)|(health|maternity) navigator|(hospital|health center) manager|sterile processing|prior authorization|support worker|direct support|foster (care|parent)|youth care|recovery specialist|family services specialist|shelter (advocate|monitor)|resident(ial)? (monitor|advocate)|houseparent|respite|imaging specialist|credentialing|speech and language|behaviou?r(al)? (specialist|intervention)|interventionist|habilitation|home helper)\b/i],
  ['education', /\b(paraprofessional|child development specialist|admissions representative)\b/i],
  ['hospitality', /\b(shift (lead|leader|supervisor)|brewista|floor (leader|lead|supervisor)|store (supervisor|team leader|leader)|visual lead|lifeguard|makeup artist|assistente de loja|personal train(er|ing))\b/i],
  ['hospitality', /\b(busser|barback|bobarista|baker|pizza maker|sommelier|scooper|waiter|waitress|wait staff|culinary|front of house|dietary aide|donation attendant|grocery|(meat|deli) (cutter|clerk|market)|room attendant|houseman|laundry|key ?holder|dispensary|caf[eé]|concession|barber|esthetician|piercer|tailor|seamstress|store representative|concierge|reservations?|travel booking|hospitality|event staff|cruise|stock associate|shift manager)\b/i],
  ['trades', /\b(service advisor|painter|detailer|lube|fabricator|general labor|plant manager|preconstruction|chauffeur|manufacturing (associate|specialist))\b/i],
  ['trades', /\b(pipe ?(layer|fitter)|(sprinkler|steam) fitter|ironworker|driller|rigger|arborist|journeyman|plumbing|pest control|auto(motive)? (body|parts|service)|(pdr|service|body|assembly|cleaning|install(ation)?) tech|dent repair|(cable|door) technician|installation (manager|specialist)|subcontractors?|pallet|picker|packer|sorter|shipping|receiving|utility locator|dredge|tugboat|courier|delivery (associate|driver)|crossing guard|traffic control|lawn care|mason|flooring|millwright|estimating|yard associate|car wash|machine (shop|builder)|tool (&|and) die|parts (advisor|manager)|textile|production (specialist|lead|associate|line|control)|(production )?line lead|manufacturing (supervisor|manager|lead)|plant supervisor|site supervisor|lot attendant|cultivation|cleaner|locksmith|restoration|transporter)\b/i],
  ['qa', /\bquality (manager|specialist|supervisor|associate|control|lead|technician|director)\b|\b(director|head|vp) of quality\b|\bsupplier quality\b/i],
  ['engineering', /\b(land survey\w*|(field|site|quantity|professional land) surveyor|survey (party|crew) chief|architectural|commissioning|bim|vdc|cadd?|mep manager|configuration manager|robotics|drone pilot|uas pilot)\b/i],
  ['science', /\b(agronom\w*|ecologist|meteorologist|archaeologist|environmental specialist|principal investigator|fisheries|scientific director|genomic|economist)\b/i],
  ['product', /\b((director|head|vp|vice president) of product|product specialist)\b/i],
  ['product', /\b(program (director|lead|coordinator|specialist|associate)|project (lead|executive|controls?|director|development manager)|product (development manager|director|builder)|(service )?delivery manager|agile)\b/i],
  ['people', /\b((director|head|vp|vice president|chief) (of )?people|chief people officer)\b/i],
  ['people', /\b(hrbp|hris|employee relations|human resource|total rewards|learning (&|and) development|training (manager|specialist)|workforce development|sourcer|recruitment)\b/i],
  ['finance', /\b(asset manager|portfolio manager|(property|claims?|field) adjuster|mortgage)\b/i],
  ['finance', /\b(trust officer|escrow|(bank )?teller|collections? (specialist|agent|manager)|(public|licensed) adjuster|appraiser|m&a|corporate development|investor relations|capital markets|cfo|risk (specialist|advisor|manager)|siu investigator|annuity)\b/i],
  ['marketing', /\b(paid media|paid social|reporter)\b/i],
  ['marketing', /\b(marketer|photographer|photojournalist|videographer|cinematographer|video (producer|editor)|news producer|creative (producer|strategist)|paid search|media (manager|specialist|relations|buyer)|(integrated )?campaigns? manager|crm (manager|specialist)|user acquisition|digital strategist|e-?commerce|shopify|events? (producer|lead|specialist|coordinator)|head of (events|social|community))\b/i],
  ['sales', /\b(partner (development )?manager|canvass(er|ing)|event demonstrator|client executive|showing agent)\b/i],
  ['sales', /\b(gtm|go[- ]to[- ]market|key account|strategic accounts|inside sale|sales(person|people)|appointment setter|lead generator|deal desk|(capture|proposal) (manager|lead|specialist)|commercial (director|manager|lead|officer)|head of commercial|(customer|account) development representative|canvass manager|partner (success|delivery) manager|strategic alliances|alliances? manager|comfort advisor|real estate broker|account (representative|specialist|associate|partner)|client (director|manager|advisor))\b/i],
  ['data', /\bai (deployment )?(strategist|training|enablement)\b/i],
  ['security', /\b(asset protection|protection (services )?(associate|officer)|police officer)\b/i],
  ['support', /\b(client (care|advocate|liaison)|customer (advocate|advisor|onboarding|retention|engagement|enablement)|contact cent(er|re)|contact representative|cx (specialist|manager|lead)|onboarding (manager|specialist)|technical (success|services)|member advocate|support manager)\b/i],
  ['software', /\b(swe|applied ai|agentic|cto|chief technology officer|tech lead|head of ai|director of technology)\b/i],
  ['it', /\b((director|head|manager|vp) of it|it (intern|director|asset)|chief information officer|crm administrator|data cent(er|re))\b/i],
  ['operations', /\b(safety specialist|chief operating officer|coo)\b/i],
  ['operations', /\b((general|branch|regional|district|area|site) manager|hse|eh&s|safety (professional|director|officer)|transportation|order management|change (?:manager|enablement)|engagement manager|bizops|community association manager|real estate manager|facility manager|service delivery|site director)\b/i],
  ['admin', /\b(office administrator|front office)\b/i],
  ['admin', /\b(document control|mailroom|office services|registration specialist|workplace (manager|associate|experience)|(executive|project) administrator)\b/i],
  ['sales', /\b(field reps?|(personal|commercial) lines (producer|account executive)|insurance producer|(in|out)bound (& outbound )?caller|family (protection|services) (representative|specialist)|(policy|member) (enrollment|services|guidance) (representative|specialist)|specialist seller|market development (manager|representative)|commercial referral partner)\b/i],
  ['healthcare', /\b((community|housing|care|resource) navigator|case ?worker|youth (advocate|worker)|(adult|child) protective services|resource family specialist|shared living provider|direct service (rehab|professional)|service attendant|home ?care|support worker|adaptive skills|strength and conditioning|transitional living)\b/i],
  ['education', /\b(baby ?sitter|classroom|teach|academic advis[eo]r|(?<!\b(payer|provider|edi|employee) )enrollment (specialist|advis[eo]r|counselor)|campus director)\b/i],
  ['hospitality', /\b(fitness (manager|specialist|associate)|personal trainer|(dog |cat |pet |mobile )?groomer|kennel|pet (care|sitter)|dog (walker|trainer|handler)|visual manager|house(hold)? manager|brew stand|key (lead|holder)|studio associate)\b/i],
  ['trades', /\b(crew lead(er)?|print shop|foreperson|(concrete |drywall |metal )?finisher|powder coater|vehicle delivery|sub-?contractor)\b/i],
  ['security', /\b(fire ?fighter|cleared escort)\b/i],
  ['engineering', /\b(surveyor|gis (specialist|manager|coordinator)|job captain|automation (&|and) controls)\b/i],
  ['operations', /\b((category|commodity|incident|duty|rental|reconditioning|licensing) manager|center (manager|administrator)|(head|director) of (manufacturing|production)|production director)\b/i],
  ['marketing', /\b((executive|senior|associate|segment|line|field|news|content|show|podcast) producer(?!\/)|performance creative|meta ads|community (outreach|engagement|relations) (specialist|manager|representative|coordinator|associate)|creator strategist)\b/i],
  ['people', /\b(employment specialist|career (advis[eo]r|coach))\b/i],
  ['healthcare', /\baba (job|career|role)s?\b|\bacupunctur\w*/i],
  ['trades', /\bgrounds keeper|\bchimney|\bproperty helper\b/i],
  ['support', /\b(response associate|member relationship)\b/i],
  // From the first night of Hireology, Paylocity, Oracle and iSolved: grocery, hotel, casino, care and yard jobs.
  ['healthcare', /\b(med tech|(rehab(ilitation)?( services)?|acute care|restorative|health) (tech|aide)|(lead )?care (professional|partner)|caregiving|resident care|homemaker|speech pathologist|dieti[ct]ian|dietician|polysomnographer|advanced practice professional|child life specialist|health and wellness|wellness director|perioperative|operating room|community support (professional|team)|hospital liaison|rehabilitation|human services? worker|(licensed )?optical (supervisor|manager|associate))\b/i],
  ['education', /\b(kid ?zone|kids? club|child ?watch)\b/i],
  ['hospitality', /\b(front end (entry|associate|manager|supervisor|lead|asst|assistant|clerk)|front end\/|beauty (advisor|counter|consultant)|cosmetics?|product demonstrator|stocker|stock (manager|assoc)|(in[- ]store|personal) shopper|to[- ]go( specialist)?$|sushi|bibibop|cake decorator|bakery|deli|produce|seafood|meat|floral|houseperson|house person|bell ?(person|man|hop)|bus ?person|valet|steward|dining|breakfast|banquet|sandwich artist|greeter|golf (shop|professional)|cosmetologist|colorist|wax specialist|sportsbook|store (director|team lead)|drive up (and|&) go|tennis professional|aquatics|fitness trainer|(poker|table games?|casino) dealer|(lobby|public area|turndown|pool|slot|fuel station|room) attendant|attendant room)\b/i],
  ['trades', /\b(parts counter ?(person|sales)?|parts counterperson|yard (staff|attendant|jockey|hostler|spotter|worker)|dock ?(worker|supervisor|associate|hand)|(freight|train) conductor|boilermaker|greens ?keeper|utility worker|line ?worker|railcar|deckhand|scaffold\w*|sanitation|janitorial|floor tech|custom applicator|corrugat\w*|(pest|termite) (management|professional)|excavator|(production|manufacturing) (team lead(er)?|supervisor)|supervisor,? (production|manufacturing)|packaging associate|body shop|lawn service)\b/i],
  ['security', /^(?!.*\bmarket surveillance).*\b(surveillance|correction(al|s) officer)\b|^(entry[- ]level |field |claims? |lead |senior |sr\.? )*investigator\b/i],
  ['finance', /(?<!\bmission )\b(assurance (experienced |staff )?(senior|associate|manager)|claims? examiner|f&i)\b/i],
  ['sales', /\b(used car manager|bdc)\b/i],
];

/** Asked last of all, for the most common titles still under Other in the Dec 24 2026 crawl; the plainest words come last. */
const PLAIN_RULES: Array<[Field, RegExp]> = [
  ['healthcare', /\b((registered|qualified|certified) medication|qmap|pta|stna|srna|(echo|gi|rad|mlt|cat|pharm|surg|x-?ray|patient care|psych) tech|mlt|home visitor|dietary (services? )?manager|nutritionist|utilization (review|management)|referral specialist|provider enrollment|dementia|lnfa|nursing home administrator|director of (care|wellness|health)|health (&|and) wellness|social services?|housing (specialist|case)|family (advocate|support|service|services) ?(worker|specialist|coordinator|partner)?|child (&|and) family|parent (support|educator)|wraparound|group facilitator|(certified )?(professional |medical )coder|cpc|autism|care (attendant|provider|associate|leader|lead|concierge)|emergency department|harm reduction|tumor registry|medical records|embryologist|orofacial|medicaid|medicare|recovery (coach|support|services?|engagement|professional)|hospitalist|infection (prevention\w*|control)|pathologist|director of social work|msw|slp|cma|infusion|permanency|supported housing|direct services?|sonographer|cyto\w*|residential (counselor|supervisor|advisor))\b/i],
  ['security', /\b((armed |unarmed |relief )?guard|red team|soc (lead|manager)|osint|(patrol|police|detentions?|correctional|parole|probation|public safety|reserve) (officer|cadet|deput(y|ies)|sergeant|lieutenant|specialist)|police cadet|sergeant|(court services|sheriff'?s?) deput(y|ies)|deputy sheriff|fire (chief|marshal|inspector|captain|plan(s)? \w+)|(assistant|deputy|battalion) fire chief|emergency (management|services|preparedness)|incident respon(se|der)|comsec|code enforcement|investigations? (officer|specialist|manager))\b/i],
  ['hospitality', /\b(bar (manager|lead|supervisor|back)|(f&b|food (&|and) beverage)|bistro|food runner|reservationist|gym (manager|attendant)|membership (advisor|manager|associate|consultant)|formalwear|store colleague|beautician|hair ?(dresser|stylist)|beauty|recreation|activity leader|lifestyle director|game (facilitator|master)|(table|casino|poker) games?|craps|game[- ]?day|(fan |video )?games? (runner|attendant|zone)|pit manager|studio (lead|manager|supervisor)|golf|jeweler|person in charge|(caf[eé]|photo booth|event) (\w+ )*attendant|travel (advisor|agent)|dog bather|bather|zip ?line|ski|snowsports|crowd control|stagehand|gatekeeper|ready[- ]to[- ]wear|store (collega|person)|(casino|cards?) dealer|visitor services|guest|usher|ticket|(full|part)[- ]time center associate|garden center|lead visual|(bell|house|public space|locker room|spa|facility|crib|parking|snack bar|party) attendant|parking|selling|front of the house|back of house|party (host|captain)|theat(er|re) (staff|attendant)|hostess|juicer|sheditor|department (manager|supervisor|lead)|manager[- ]in[- ]training|manager trainee|overnight manager|meal service|verk[aä]ufer|swim|volleyball|softball)\b|^dealer\b/i],
  ['finance', /\b((ar|ap|a\/r|a\/p) specialist|automotive biller|biller|cost (manager|management|control|accounting|lead)|pricing|payments? (processor|specialist|manager|analyst|lead)|fraud|restructuring|acquisitions (associate|manager|director|analyst)|asset manag\w*|cpas?|collections|debt collector|quantitative|internal controls|private (markets|equity|credit)|valuation|grants? (accountant|financial)|fixed income)\b/i],
  ['trades', /\b(service (manager|supervisor|lane|director)|cnc|tube bender|laminator|window tint\w*|tinter|packing|packag(er|ing)|stacker|shipper|material handling|case stacker|jigger|fahrer|mechatronik\w*|elektronik\w*|mechanik\w*|bus attendant|fire alarm|parts (associate|specialist|runner|department|director|person|consultant|professional)|parts (&|and) service|warranty (administrator|clerk)|field supervisor|steamfitter|pipe ?fitter|fitter|toolmaker|loader|unloader|(auto(motive)? )?detail(ing)? (supervisor|manager|specialist)|wash ?bay|(boat|car|truck|pressure) washer|(low voltage|gas|electrical|service|field|lube|lift|safety|water) tech|wireman|assembly (associate|team|lead|worker)|(remodeling|roofing|electrical|plumbing|hvac|carpentry|maintenance) helper|^helper|heavy (highway|equipment)|grounds(man|men| worker| crew)|upholsterer|grinder|polisher|shop (manager|lead|foreman|supervisor|hand)|yard hand|custodial|crew chief|snow (removal|shovel\w*|plow)|dock|refrigeration|deburr\w*|stone|tree|wash(er)? attendant|cabinet|glazier|paving|asphalt|sitework|earthwork|millwork|(aircraft|airframe|avionics) \w+|(waste|recycling) \w+|rental (representative|associate|agent)|environmental services|equipment specialist|lot manager|crewchief|low voltage|stores person|truck|trucking|tow)\b/i],
  ['legal', /\b(trademark|(government|legislative|federal|public|external|regulatory|political) (affairs|relations|policy)|public policy|policy (director|manager|advisor|analyst|lead|associate)|trust (&|and) safety|kyc|aml|fincrime|financial crimes?|conflicts|court|deposition|notary|e-?discovery)\b/i],
  ['operations', /\b(resident services?|property management|allocator|allocation|station manager|area supervisor|materials? (manager|specialist|flow|planning|planner|coordinator|supervisor)|cycle counter|import|export|customs|expedit(o|e)r|distribution|freight (broker|agent)|terminal manager|continuous improvement|lean|process improvement|operational excellence|acquisition specialist|vendor|supplier|executive director|chief executive officer|ceo|managing director|business manager|center director|director of real estate|real estate (associate|director)|site (lead|leader)|transformation|property (associate|administrator)|community (director|association)|building experience|recertification specialist|program (supervisor|officer|staff|integrator)|town manager|city (manager|treasurer|clerk)|deputy director|field manager|flight|pilot|safety)\b/i],
  ['marketing', /\b(sem manager|campaigns? director|(?<!\b(professional|product|business|software|youth|economic|corporate|international|talent|leadership|land) )development (director|associate|officer)|social (lead|manager|strategist|producer)|editorial|news|anchor|broadcast|audience|(aeo|seo|geo|content|brand|growth|creative|media|deliverability|programmatic|marketing) (strategist|director|lead|specialist|manager|planner)|generative engine|ugc|influencer|creators?|(customer|user) acquisition|conversion rate|programmatic|(director|head|vp|manager),? (of )?(\w+ )?events|events? (director|manager|intern|marketer)|podcast|(major|planned|principal|leadership|annual) (gifts?|giving)|gifts? officer|philanthropy|fundrais\w*|donor|(institutional|individual) giving|advancement|grants? (manager|writer|specialist)|director of development|chief development officer|(vp|vice president),? (of )?development$|community (engagement|lead|manager|outreach)|outreach specialist|blog|interpreters?|translators?|translation|linguist|producer)\b/i],
  ['product', /\b((director|vp|vice president|svp|head|lead),? (of )?product|product (leader|intern|associate|partner|strategy|strategist|experience|expert|enablement|lead|analyst|innovation|line|development|lifecycle)|(client |service |technical )?delivery (lead|director)|project (specialist|intern|associate|supervisor|scheduler|administrator|development)|mission manager|technical project|pmo|change management)\b/i],
  ['people', /\b(disability and absence|leave of absence|people (lead|generalist|services|specialist|coordinator|manager|and)|employee (experience|engagement|onboarding)|culture|trainer|(?<!\bin )training|onboarding|career development|dei|labor relations|headhunter)\b/i],
  ['it', /\b((enterprise |business |lead |it )?applications? (administrator|manager|specialist|support|owner)|(business|enterprise|information|it|erp|crm|pos|cx) systems?|(?<!\b(water|power|alarm|fire|hvac|irrigation|building) )systems? (manager|specialist|integrator|support|architect)|(jira|citrix|netsuite|onestream|cloud|platform|mobile device|cmms|database|systems?|technology|linux|windows|azure|aws|splunk|vmware|itsm|salesforce)( \w+)? administrat(or|ion)|administrator,? database|itsm|finops|salesforce manager|pc support|deskside|technology (director|manager|specialist|services)|workday|sap|oracle|servicenow|sharepoint|epic|primavera|av (tech\w*|specialist|project|installer)|audio ?visual|configurator|technical administrator|director,? it)\b/i],
  ['software', /\b(deployment strategist|forward[- ]deployed|solutions? architect\w*|technical lead|head of (engineering|platform|ai)|platforms? (lead|manager|owner)|(?<!\b(family|therapeutic|mission) )integrations? (lead|specialist|manager)|(vp|head|director),? (of )?ai|ai (transformation|solutions?|product|engineer\w*|automation|systems?|native|lead|manager|specialist)|web(site)? (manager|producer|specialist)|(java|angular|cobol|abap) \w+)\b/i],
  ['data', /\b(voice record\w*|(speech |audio |video )?recording participant|language project contributor|transcription|transcriptionist|annotation|insights?|ai (training|evaluat\w*|participant)|knowledge (base|management|manager)|measurement)\b/i],
  ['design', /\b((concept|character|environment|lighting|3d|2d|vfx|technical|storyboard|texture|ui|surface|cg|graphic|visual effects|level|production|staff|lead|senior|digital) artist|artist|user experience|human factors|usability|model maker|colou?rist|exhibit\w*|curator|interiors?)\b/i],
  ['science', /\b(zookeeper|zoo |orchardist|horticultur\w*|hydro\w*|naturalist|wildlife|botan\w*|zoolog\w*|conservation|environmental|sampling|analytical|biomanufacturing|bioprocess\w*|cell therapy|formulation|embryolog\w*|r&d|sustainability|geoscien\w*)\b/i],
  ['qa', /\b(quality|verification|validation)\b|^((senior|sr\.?|lead|junior) )?qc\b/i],
  ['engineering', /\b(survey manager|resident project representative|instrumentation|radar|chip|asic|semiconductor|telecom\w*|transmission|substation|plan reviewer|zoning|urban plann\w*|wireline|hydrogen|nuclear|photonics|optics)\b/i],
  ['education', /\b(nursery|early childhood|ed tech|erzieher\w*|dean|mentor|youth|kids|children'?s?|aftercare|after[- ]care|student|academic|literacy|librar\w*|language (coach|expert)|chess|scholars?|curricul\w*|facilitator|(math|science|english|reading) (expert|specialist|interventionist)|(grade|k-?\d+) )\b/i],
  ['sales', /\b((new|used) car manager|internet manager|landman|new business|closer|director of accounts|account (leader|lead|supervisor|strategist|coordinator)|independent dealer|market (manager|president|leader|director)|solutions? (director|manager|executive|specialist|consult\w*|lead)|field representative|(?<!change )enablement|(alliance|partner|partner program|channel|commercial|revenue) (director|manager|lead|program|specialist)|retention specialist|(franchise|route|remote|life|licensed|medicare|benefit) (agent|sales|development)|agent (in training|trainee|apprentice)|closing|quoting|bid (manager|specialist)|proposals?|rfp|monetization|business (relations|dev))\b/i],
  ['support', /\b((client|customer|member|user|guest|participant|provider) (\w+ )?(solutions|associate|specialist|support|engagement|delivery|services?|success|operations|manager|lead|coordinator|experience|representative|director|partner)|professional services|implementation|deployment (lead|manager|specialist)|support (associate|lead|specialist|representative|staff|agent|supervisor|manager)|call handler|csr|service (representative|specialist|associate|advisor))\b/i],
  ['admin', /\b(executive (business )?partner|records?|scheduling|scheduler|file|filing|administrator|administration|business administrator|office|receiver|front desk|typist|student worker|municipal clerk|permit \w+)\b/i],
  ['healthcare', /\b(health(?!\s*$)|wellness|clinic|cnas|rns|lpns|payer enrollment|community support|hospital|care|prn|aide|nutrition|fertility)\b/i],
  ['marketing', /\bstrategist$/i],
  ['finance', /^(?!.*post[- ]market).*\b(risk|capital|fund (manager|accountant|administrat\w*|operations|controller)|lending|claims?|payments?|reimbursement|procure\w*|family office)\b/i],
  ['trades', /\b((1st|2nd|3rd|first|second|third) shift|shift (supervisor|lead)|production|assembly|manufacturing|tool|repair|installation|fabrication|helper|locator|operari[oa]|operador|washer|laborer|utility|mill|automotive|vehicles?)\b/i],
];

/** What was still under Other in the longer Dec 24 2026 crawl. */
const REST_RULES: Array<[Field, RegExp]> = [
  ['operations', /^\W*(?:entry[- ]level )?management trainee\b/i],
  ['hospitality', /\b(?:wait help|hooters girl|gas station|arcade|front service|pawnbrokers?|spa manager)\b/i],
  ['healthcare', /\b(?:release of information|mobile crisis|supported living|mstc)\b/i],
  ['finance', /\b(?:foreclosure|cash posting)\b/i],
  ['trades', /\b(?:package handlers?|swine|lot support|(?:steel|iron|metal|building|scaffold|crane|tent|precast) erectors?|(?:coil|motor|armature) winders?|(?:seed|egg|grain|bird) handlers?|dive (?:supervisor|tender)|clean-?up crew|grounds ?keeping crew)\b/i],
  ['healthcare', /\baba (?:fieldwork|mentee|(?:mid[- ]level )?supervisor)\b/i],
  ['healthcare', /\b(?:med ?techs?|neurosurgeons?|neonatolog\w+|orthoptists?|aesthetic injector|advanced? practice provider|efda|qidp|intellectual disabilities professional|residential specialist|crisis (?:worker|advocate)|forensic interviewer|huc|milieu specialist)\b/i],
  ['trades', /\b(?:trash|garbage|refuse|recycling) collectors?\b|\bcollection attendant\b|\bsewer\b(?! authority)|\bsnow ?makers?\b|\btankerm[ae]n\b|\b(?:ranch|farm|barn|stable) (?:hand|worker|staff|manager|help)s?\b|\bmaterial processor\b|\bbatch ?maker\b|\bbaggage handler\b|^general worker\b|^craftsm[ae]n\b|\bbuilding service worker\b|^evs\b|\bevs (?:supervisor|manager|ambassador)\b/i],
  ['hospitality', /\b(?:butler(?! county|,)|sandwich maker|wait ?staff|(?:bell ?stand|beach|pantry|count team|play center) attendant|carry ?out|linen runner|spa (?:specialist|supervisor)|(?:cheese|wine|sporting goods|counter|fitness center|alterations|store returns) associate|(?:starbucks|boutique) manager|gerente de tienda|^floor staff|outside service (?:personnel|staff)|f (?:and|&) b supervisor|wine director|stockroom supervisor)\b/i],
  ['education', /\b(?:montessori guide|secondary principal|resident advisor|resident director|preschool program)\b/i],
  ['operations', /\b(?:(?:apartment|resident|building|association|park) manager|building supervisor|occupancy specialist|housing choice voucher)\b/i],
  ['finance', /\b(?:(?:personal|business|phone) banking|banking relationship|loss mitigation|collection management officer|casualty general adj)\b/i],
  ['security', /\b(?:bike officer|control room officer|animal services officer|juvenile (?:supervision|tracking|detention))\b/i],
  ['marketing', /\b(?:(?:group )?copy supervisor|street team|showrunner|story desk|communications? manager|pr vice president|vice president,? pr)\b/i],
  ['admin', /\b(?:clerical specialist|mail ?room associate|welcome desk|order taker|title processor)\b/i],
  ['healthcare', /\b(victim (services )?advocate|(family|parent) peer|aac specialist|augmentative|therapeutic specialist)\b/i],
  ['security', /\b(animal control|park ranger|probation)\b/i],
  ['engineering', /\b((architecture|survey|public works|land development|land\/site development|site development|materials) (intern(ship)?|co-?op|new grad)|intern\W+(architecture|materials)|architecture \(mid|(?<!(?:program|and) )controls specialist)\b/i],
  ['finance', /\b(property general adj|transaction processing|fiduciary|banking specialist)\b/i],
  ['trades', /\b(manifold attendant|van rider|pen rider|fuel delivery|garage door|deed restriction|pick[ ,/-]*pack|touch[- ]up crew|product handler|temp(orary)? turns|converting supervisor|fiber supervisor)\b/i],
  ['hospitality', /\b(counter professional|locker room|pool manager|brew stand|sampler|colou?r (&|and) curl|event supervisor|night manager|bar prep)\b/i],
  ['education', /\b(preschool floater|makerspace)\b/i],
  ['admin', /\b(eligibility specialist|intake (manager|supervisor|specialist)|document management)\b/i],
  ['healthcare', /\b(cotas?|sterile process\w*|self[- ]directed (services|care)|house supervisor|rehab liaison|treatment specialist|residential (associate|manager)|(case management|nurse) director|chhas?|radiographer|ultrasonographer|director of rehab\w*|hims?|suture|iop|group home|home manager|parent partner|med-peds|caretaker|caretaking|trauma)\b/i],
  ['security', /\b(siu|special investigations?|field investigator|reports officer|intelligence)\b/i],
  ['hospitality', /^(food )?runner$|^expo$|\b(funeral (attendant|assistant)|shucker|eyewear|dunkin|burger king|mcdonald'?s|store (perishable|department|leader)|omnichannel|apparel (processor|hanger)|manager on duty|airline passenger|airside|seasonal (?:center )?associate|(at your service|backstage|support) captain|fountain worker|door ?person|event crew|activit(?:y|ies) specialist|wedding|venue|presale club|tortilla)\b/i],
  ['trades', /\b(blaster|fire sprinkler|make ready|value stream|zone lead|energy marshal|grounds ?person|order filler|mold maker|colou?r mixer|crane|replenisher|instalador|trabajador de construcci[oó]n|shed builder|common area attendant|stock control)\b/i],
  ['science', /\b(geophysic\w*|geotech\w*|agronom\w*|enumerator|beekeep\w*)\b/i],
  ['finance', /\b(title (specialist|examiner|officer)|property adj\w*|community banking)\b/i],
  ['marketing', /\b(newscast|proofreader|community relations|consumer engagement)\b/i],
  ['operations', /\b(materials? management|service center|location manager|hub specialist|land (?:solutions|agent)|right of way)\b/i],
  ['education', /\b(day ?care|program aide?|tchr|para i|campus ambassador|sports official|scout)\b/i],
  ['support', /\btier (1|2|3|i{1,3}) support\b/i],
  ['engineering', /\bpower systems?\b/i],
  ['data', /\b(language (evaluator|specialist)|bilingual project contributor|field interviewer|reporting specialist)\b/i],
  // Read by eye from the 900 most common titles still under Other (DECISIONS 231).
  ['healthcare', /\b((rep )?mobile examiner|bht|monitor tech|scribe|coding specialist|mds (specialist|coordinator)|director of mds|(or|surgical) circulator|er tech|mri tchnl|neurodiagnostic|lna|ob\/?gyn|prosthodontist|ecmo|substance (use|abuse)|aprn|telecardiolog\w*|hearing aid|teletherap\w*|(blood bank|cancer|cardio\w*|oncology)|chemotherapy|sub-?investigator|orderly|specimen process\w*|behaviou?r(al)? support|disease management|rare disease|cardiac|social service worker|foster care|employment support professional|life enrichment)\b/i],
  ['hospitality', /\b(ma[iî]tre d'?|linecook|butcher|(dairy|deli|store|beverage|slots?|cage|rooms?( division)?) (supervisor|manager|director)|director of (rooms|beverage)|supervisor store|home shopping|gm\/hbc|drug gen mdse|cheese shop|dairy\/|stove person|mini ?bar|count room|floor ?person|fitness (center )?attendant|(park|sports|attractions?|suite|tennis shop|donation( door)?|donation and backroom) attendants?|tour guide|foh|bar (&|and) coffee|go[- ]?kart|(resort|club|showroom) manager|fitting room|cajer[oa]|equipo de cocina|visitor experience|grill ?master|storekeeper|stockist|caesars rewards|part[- ]time associate)\b/i],
  ['trades', /\b(foundry|roustabout|sheet ?metal|drywall|(stud )?framer|woodworker|cabinet ?maker|stitcher|sander|mold setter|insulator|shipfitter|journeyperson|warehouse(man|r)|order selector|transloader|cargo handler|(pipe|gas) fuser|fiber optic|splicer|yard (supervisor|manager)|gardener|mower|grounds (attendant|specialist)|flagger|day ?porter|cleaning (supervisor|manager)|weatherization|handy ?person|tradesman|skilled trades|(sand )?hauler|heavy rigging|compounder|plant associate|poultry|broiler|lime applicator|applicator|install(ation)? (crew|manager)|air filter|fueler|commercial diver|lot tech|parts puller|pick (&|and) pack|pick up (&|and) delivery|storm damage|superintendente|(asociad[oa]|auxiliar|coordinador[a]?|operari[oa]) de almac[eé]n|procesador|climber|dismantler|clothing processing|scalehouse|farm manager)\b/i],
  ['finance', /\b(assurance intern|transaction advisory|cash management|(travel|t) (&|and) expense|bursar|retirement plan|(crop|liability|injury|property|general|claims) adjusters?|subrogation|order to cash|sec reporting|commercial lines|bill review|default servicing)\b/i],
  ['marketing', /\b(publicist|(digital|integrated) media|paid ads|media associate|ppc|multimedia|campaign specialist|public information officer|global campaigns|director,? (search|social|sem)|manager,? social|head of video|abm manager|affiliate manager|market activation|(ogilvy|publicis|burson)\b.*\bintern\w*)\b/i],
  ['design', /\b(creative (associate|generalist|technology)|art direction|director,? creative)\b/i],
  ['security', /\b((flex|multi[- ]site|armed|courtesy) officer|counterintelligence|alarm monitor|sheriff|gsoc|foreign disclosure|program protection)\b/i],
  ['science', /\b(toxicolog\w*|epidemiolog\w*|bioinformatic\w*|radiochemi\w*|forester|biomechan\w*|bioanalytical|archaeolog\w*|protected species|dmpk|head of chemistry|remediation)\b/i],
  ['engineering', /\b(instrument(ation)? tech|nde specialist|eng tech|modeling (&|and) simulation|automation tech|(water|wastewater)\b.*\b(modeling|resources)|water resources|bridge inspection|metrology|architecture (intern\w*|practice)|configuration management|power development|weights engineer)\b/i],
  ['sales', /\b(wholesal\w*|renewals? (manager|specialist)|strategic partner|pursuit manager|capture director|consejer[oa] de ventas|asesor[a]? de ventas?|national accounts|commercial real estate|retirement sales)\b/i],
  ['people', /\b(leave specialist|personnel specialist|organi[sz]ational development|leadership development|people (experience|rewards|technology|advisor)|director people)\b/i],
  ['legal', /\b((employment|labor( and employment)?) (litigation|associate)|associate,? employment litigation|document reviewer|congressional affairs|licensing (lead|specialist)|trusts? (&|and) estates?)\b/i],
  ['it', /\b(it (lead|infrastructure manager)|dc tech|technology representative|(vice president|director|vp|head),? (of )?technology)\b/i],
  ['support', /\b(customer relationship|escalations manager|(access|communication) center|triage specialist)\b/i],
  ['operations', /\b(real property|purchaser|order (entry|processing)|facility (associate|lead)|resource management|vegetation management|move manager|travel (&|and) expense)\b/i],
  ['education', /\b(athletic director|(waterfront|residence) director|para\b.*\b(center|special|ex ed)|instructional manager)\b/i],
  ['data', /\b(transcriber|demographer|forecasting)\b/i],
  // Read by eye from 130 jobs the rules above left out (DECISIONS 223).
  ['healthcare', /\b(dosimetrist|mammographer|otolaryngologist|gynecologist|steriliz\w* tech\w*|cath lab|cv tech|multimodality tech|precertification|(pro(fessional)? fee|facility) coder|(facility|medical|inpatient|outpatient) coding|coder|lmt|advanced provider|peer recovery|dsa|day (support|treatment)|companion|licensed md)\b/i],
  ['science', /\b(microbiolog\w*|micro tech|specimen prep)\b/i],
  ['software', /\b(devsecops|scrum (leader|master)|applications? team lead|mobile application|aws|head of cloud|ai evangelist)\b/i],
  ['it', /\b(network (and|&) systems|corp(orate)? it|enterprise service management|manager,? applications)\b/i],
  ['security', /\b(ciso|constable|armorer)\b/i],
  ['hospitality', /\b(dual rate|poker|vlt|group fitness|cafeteria|park attractions|tour crew|(cart|range) attendant|video lottery)\b/i],
  ['trades', /\b((diesel|sheet metal|plumbing) apprentice|apprentice|screen printer|irrigation|traffic signal|warehouseperson|cleaning specialist|lot specialist|boat paint|pattern maker|obrero|move management|inspection manager)\b/i],
  ['sales', /\b(sales(man|woman|person)|car salesman|vice president of franchise|affiliates|broker)\b/i],
  ['finance', /\b(treasurer|commercial banking|mergers (&|and) acquisitions|m&a|impact investing|annuities|cas manager|taxation|transaction management|branch experience)\b/i],
  ['marketing', /\b(creative services|video director|digital intern|outreach manager)\b/i],
  ['operations', /\b(logistician|plant director|chapter director|organizational effectiveness)\b/i],
];

/** Read by eye from the 8,700 titles still under Other on Dec 25 2026. Asked last, so nothing filed before moves. */
const LEFT_OVER: Array<[Field, RegExp]> = [
  ['education', /\((?:SME|subject matter expert)\) advisor$|\bprincipal in residence\b|\b(?:founding|vice|elementary)[- ]principal\b|\b\d\d-(?:20)?\d\d\)?:? .*\bprincipal\b|\bTOSA\b|\bresidence life\b|\bcollege access\b/i],
  ['healthcare', /\bC\.N\.A\b|\bblood ?bank tech|\bambulance attendant\b|\bambulatory (?:services|practice)\b|\badmitting (?:rep|worker)\b|\badult case manage\w*|^BHPs?\b|\b988 follow-up\b|\bPT, ?OT\b/i],
  // Pilots by the plane they fly; a captain in a restaurant or a yard has none.
  ['operations', /\b(?:ATR|ATB|SIC|PIC|7[0-9]7)\b.*\b(?:captain|first officer)\b|\bcaptain\b.*\b(?:G\d{3}|citation|king air|challenger|gulfstream)\b/i],
  ['security', /\barmed .*\bpatrol\b/i],
  ['trades', /\bweld(?:ing|er)?\b(?!.*\bengineer)|\b(?:blow|core)[ /-]?mold(?:er)?\b|^molder\b|\bbatcher\b|\bdeck hand\b|\bbarge worker\b|\bblast crew\b|\bcan make\b|\bshift mixer\b|^mixer\b|\bwashperson\b|\b(?:window|residential|commercial|LCM) install\b|\binstall (?:lead|master|specialist|trainee)\b/i],
  ['hospitality', /\bstretch professional\b|\bracquet (?:sports )?pro(?:fessional)?\b|\b(?:club|bingo|arena|beverage|activities) attendant\b|\bevent captain\b|\basesor de belleza\b/i],
  ['marketing', /\bcopyeditor\b/i],
  ['legal', /\b[12]L\b.*\bsummer associate\b|\bsummer associate\b.*\b[12]L\b/i],
  ['healthcare', /\bstretch (?:specialist|therapist)\b|\btechnican\b.*\bbehavior\b|\bbehavior(?:al)? techni?c[ai]n\b|\bdialysis tech\w*|^RMA$|^HCA$|\bmedication (?:tech|aide?)\b|\blive[- ]in\b.*\b(?:caregiver|weekend)\b/i],
  ['trades', /\btechician\b|\bcusodian\b|\bexterminator\b|\bwindow (?:washing|washer|cleaner)\b|\bramp scrubber\b|\bline service (?:professional|technician|specialist)\b|\bauto(?:motive)? detailing\b|\bgrounds maint\w*|\blot hand\b|^labor$|\bprocessing workers?\b|\blight industrial\b|\bdonation (?:processor|center)\b|\bretail receiv\w+/i],
  ['hospitality', /\bbeertender\b|\bback ?waiter\b|\bbar attendant\b|\bbeverage runner\b|\bbook ?seller\b|\b(?:subway|domino'?s|store|shop) manager\b|\bshop attendant\b|\bhospitalitiy\b|\brover\b(?=.*health inn)/i],
  ['support', /\bpassenger service\b|\bairport (?:representative|agent)\b/i],
  ['finance', /\b(?:deposit|debit card|disbursements?) specialist\b|\bprotection adjuster\b|\bcontribution processor\b/i],
  ['marketing', /\bbranding specialist\b|\bexecutive communications? (?:specialist|manager)\b|\bscript ?writer\b/i],
  ['legal', /\bAGC\b|\blitigation\b/i],
  ['operations', /\b(?:aviation captain|captain, aviation|gulfstream|phenom \d+|global \d{4} captain|second in command)\b/i],
  ['healthcare', /\bCT scanner tech|\bcoding (?:supervisor|manager)|\bdocumentation and coding\b/i],
  ['marketing', /\b(?:interpret\w*|interpreteer)\b|\b(?:campaigns?|sponsorships?|newsletter|social publishing|storyteller|bureau chief|press (?:advisor|secretary)|PR (?:specialist|manager|intern)|\(PR\)|thought leader|advertising|marketplace media|publishing|sports commentator|commentator|photgrapher|photo intern|partner marking|tiktok|digital commerce|web(?:site)? (?:&|and|experience|presence)|omni activation|props|listing optimi[sz]ation)\b|\b(?:grants?|gifts?|giving|donors?|advancement|foundation relations|stewardship) (?:manager|officer|director|specialist|lead|coordinator|intern|associate|and|&)|\b(?:giving|foundation relations)\b|\bdevelopment (?:and|&) alumni\b/i],
  ['healthcare', /\b(?:stretch (?:lead|practitioner)|med asst|sterile|steriliz\w+|imaging|ultrasona?gra\w+|polysomnogra\w*|sleep (?:associate|open rank)|RTT|RDH|MLS|NICU|(?:P)?CICU|med\/surg|MRI|wound|hyperbaric|allergy shot|histolog\w*|mohs|milieu|prescri(?:ber|ption)|funeral director|embalmer|donation specialist|investigational drug|assisted living|transitional housing|recovery (?:advocate|staff)|treatment manager|SUD|chest pain|heart|dermatolog\w*|MFT|counseling|speech pathology|family (?:partner|integration|visitor)|healthy families|intellectual (?:and|&) developmental|developmental disabilities|special needs|IIH|IHBTC|crisis|suicide|prevention (?:specialist|navigator)|snap navigator|client navigator|outreach navigator|orientation (?:&|and) mobility|supportive living|supported employment|community integration|community living|residential (?:staff|relief)|relief\/residential|residence staff|referral representative|referral\/auth|teen parent|per diem associate|medication|CASAC\S*|mobile response team|rehab)\b/i],
  ['healthcare', /\b(?:shelter|(?:re)?housing|homeless\w*)\b.*\b(?:support|advocate|navigator|navigation|monitor|floater|associate|manager|attendant|worker|supervisor|specialist|residential)\b|\bpre[- ]housing\b/i],
  ['education', /\b(?:camp|camps|adventure trip|montessori|scholarships?|university advisor|college fair|playground|yard duty|extended day|room leader|IEP|headmaster|homeschool|parent liaison|kids ?club|kids environment|tot drop|infant toddler|parents night out|english as|enseignant\w*|math ta|grader \(|department chair|science presenter|skill builder|referee|jazz ref|soccer|swimming|gymnastics|pickleball pro|tennis pro|football showcase|externship advisor|student success|career and professional success|youth)\b/i],
  ['hospitality', /\b(?:BOH|FOH|pickleball|tennis|front\/service|lifecafe|life ?spa|class experience|studio (?:experience|leader)|cafe|café|coffee|starbucks|7 ?brew|dietary|salad|sandwich|ramen|BBQ|pitmaster|pasta maker|lead sauté|brewer|tasting room|takeout|cookie trailer|room service|room prepper|stewarding|housemen|bell[- ]attendant|uniform attendant|lodge attendant|innkeeper|ma[iî]tre|restu?a?rant|gaming agent|inspections floor|hoops|rink|racetrack|track attendant|cinema|movie theat(?:er|re)|lift attendant|ice bin|fitness|exercise specialist|lash|salon|spa desk|style advis[eo]rs?|styling|styler|gallery leader|visual merch|sales floor|store|thrift|convenience|retail|clothing|apparel|shoe|convenience|dispensing agent|leader in training|skycap|visitor access|gatehouse|welcome center|entertainment center|event (?:set[- ]?up )?(?:crew|associate|manager)|special events?|meeting manager|meetings and events|crisp & green|bagg?age wrangler|wine|beer|deli|bakery|takeout|lunch attendant)\b/i],
  ['security', /\b(?:lieutenant|corporal|marshal service|peace officer|humane law|HUMINT|targeter|targeting (?:officer|specialist)|exploitation|signature reduction|biosurveillance|use of force|pretrial|community corrections|juvenile|critical investigations|investigations lead|investigator|case checker|RMF|cyber\w*|SOC watch|screener officer|seasonal ranger|^ranger|sensitive activities|building monitor|facility monitor|overnight monitor|first aid)\b/i],
  ['engineering', /\b(?:(?:land|site)(?:\/site)? development|NEPA|NDT|storm ?water|water\/wastewater|traffic (?:&|and|technical)|public works|building envelope|facades?|materials (?:&|and) chemical|chassis|suspension|crashworthiness|CAE|FACTS systems|power (?:electronics|delivery)|mass properties|propulsion|radiation-hardened|draftsman|metrologist|permitting|wind turbine|energy (?:services|storage)|PLC|aviation|IPT lead|optical sensing|survey (?:&|and|rod|,)|^survey\b|survey internship|rodman|party chief|resident engineer|owners authorized|building controls|life ?cycle manager|CAD|drafting|GIS|geospatial|device development|terracon)\b|\bspace systems\b/i],
  ['trades', /\b(?:street sweeper|sweeper|sanitor|greaseman|oiler|craftsman|gunsmith|carpentry|bodega|concreto|remoción de nieve|teleoperator|turf|powder ?coat(?:er|ing)?|paint prepper|metal sprayer|wax injector|tin dip|wire ?cutter|wireperson|harness builder|panel builder|instrument maker|machine setter|trimmer|retreader|lumber grader|floorhand|roustabout|crewm[ae]n|mobile crew|hole watch|rigging|stockyard|salvage processor|iron pourer|casting|cushion filler|laser operator|extrusion|bindery|pre-?press|press extrusion|screen print|imprinting|finishing specialist|injection mold\w*|x-ray processor|boiler|refinery|wafer fab|machining|tooling|foundry|e-coat|kit(?:ting)?|materials tugger|whse|warehouse|order builder|stock|yard ii|hauling|hazardous material|water mitigation|cleaning|clean team|house cleaning|wash crew|furnishings tech|renovation|line c&m|line services|drilling|outside service|pit tech|plant supervisor|route (?:supervisor|manager)|router supervisor|road supervisor|shuttle bus|freight|postharvest|post - harvest|greenhouse|farm|harvest|growing|livestock|seating|product grading|service technician|fuel|crane|recycling|spring department|tank technician|(?:ton|port|vessel|boat|charter) captain|master\/captain|skipper|cruiser|piloting mate|fishing|aftermarket|tire|lot attendant|fabric department|moving|movers?|cut(?:ter|ting)|unit \w+ equip|section mgr equip|equipment operator|equipment worker|warranty)\b/i],
  ['operations', /\b(?:real estate|propert(?:y|ies)|HOA|rental property|resident representative|resident (?:experience|engagement|associate)|affordable housing|homeownership|easement|ROW\b|land\/row|site (?:selection|acquisition)|new market|boarding agent|business continuity|resilienc[ye]|process (?:excellence|lead)|business process|performance improvement|project (?:team lead|delivery|closeout|execution|controls)|program (?:controls|delivery|manger|integrity)|project mgmt|capacity management|supply (?:specialist|acquisition)|materials? control|merchant|merchandising|buying|category|yield management|rental equipment|equipment manager|facilit(?:y|ies) (?:director|crew|management|supervisor)|workplace (?:director|experience|delivery)|OHS|HSET|industrial hygiene|strategic (?:negotiator|business advisor)|sourcing|logis[ti]*ic\w*|returns|outbound|inbound|opportunity to (?:cash|order)|business (?:unit director|advisory|management|performance)|consulting|innovation manager|governance|optimization manager|network optimization|deployments?|deployment staff|gift and swag|subcontracts?)\b/i],
  ['finance', /\b(?:bank(?:ing)?|trust (?:advisor|associate)|private client|high net worth|banker|relationship (?:specialist|liaison|advisor)|client processing|money movement|cash (?:&|and) coin|coin vault|transaction(?:s| processor)?|corporate actions|special servicing|servic(?:er|ing recoveries)|borrower|home equity|deductions|disputes|chargebacks?|external reporting|SOX|order-to-cash|US equities|hedging|trade execution|origination|fund formation|portfolio management|special assets|personal lines|general liability|liability|retirement|payor enrollment|RCM|posting supervisor|rebate|universal associate|value management|transfer of assets|IRIS consulting|collector|funding specialist|appraisal)\b/i],
  ['legal', /\b(?:family law|immigration|governmental affairs|global affairs|public affairs|polic(?:y|ies)|legislative|advocacy|labor (?:liaison|representative|relations|investigator)|department of labor|human rights|licensing|issues management|fiscal mapping|convenings|rechts\w*|laws?)\b/i],
  ['sales', /\b(?:AE\b|acount executive|account (?:solutions|advisor|development)|agency (?:relations|development)|partner(?:ships?)? (?:development|acquisitions|success|experience|management|and program)|(?:regional|national|executive) business director|distributor manager|chain manager|smb|mid[- ]market|new logo|new verticals|commercial (?:business|development)|enterprise development|enterprise demand|home solutions expert|product genius|genius - |ventas|sale associate|in-?plant representative|RV (?:acquisition|lifestyle)|product demonstration|product (?:representative|advisor)|service drive|membership|member advisor|TO in house|canvass\w*|peloton|industry coverage|client (?:coverage|relationship)|market specialties|pivot group|outdoor traveler)\b/i],
  ['support', /\b(?:product success|success manager|CX|customer (?:on-site|experience)|cust(?:omer)? (?:serv(?:ice)?|supp)|support (?:engagement|escalations|manager)|premium support|global support|member expert|seller experience|agent experience|resolution(?:s)? (?:associate|partner)|work order|e?services specialist|service management|service (?:lead|delivery)|servicing|CMR)\b/i],
  ['it', /\b(?:IT\b|IT\/IS|information manager|systems? (?:and|&) network|network (?:specialist|director|evaluator)|help ?desk|mainframe|M365|sharepoint|laserfiche|onestream|coupa|netsuite|salesforce|successfactors|zoom uc|identity manager|technology (?:workplace|modernization|iii)|PLM|desktop request|video\/audio|on-?site av|AV team)\b/i],
  ['software', /\b(?:enterprise architecture|platform architect|release manager|cloud (?:ops|services)|applications|devops|cryptography|integrations? (?:subject|&|support)|technical systems owner|configuration)\b/i],
  ['data', /\b(?:revops|taxonomist|catalog(?:er)?|generative ai|AI conversation|recording contributor|image processing|evaluation (?:&|and) assessment|monitoring, evaluation|informatics|reporting (?:&|and) analysis|HEOR|pharmacometrics)\b/i],
  ['people', /\b(?:people attraction|people team|workforce (?:specialist|supervisor|initiatives)|on-?site (?:specialist|manager|supervisor)|employment services|job development|placement specialist|resource manager|global mobility|military personnel|federal personnel|reward manager|associate experience|learning solutions|HRT|labor management|DEERS|employer engagement|performance supervisor|team experience)\b/i],
  ['science', /\b(?:neuroscientist|chemistry|translational science|sports science|macaw|animal keeper|fish culturist|forestry|natural resources|cyanobacteria|lake & pond|protein|phase i\b|environmental site|comparative medicine|drug substance|early detection|med(?:ical)? affairs|MSL|quantum|applied science|science intern|sub[- ]investigator)\b/i],
  ['product', /\b(?:product (?:strategist|senior director|vice president|internship|ops|approval)|founding product|product and technology|MBA full-time hire - product)\b/i],
  ['qa', /\b(?:QC|QAQC|QA\/QC|FSQ|inspection supervisor|property inspection|quality)\b/i],
  ['design', /\b(?:graphics specialist|compositor|animation|creative studios|next-gen studio|digital imaging)\b/i],
  ['admin', /\b(?:mail (?:&|and) copy|scanner|unit svc asst|office|eligibility|intake|registration manager|information desk|supervisor, case processing|specialist, client)\b/i],
];

/** "Truck Drivers", "Real Estate Agents Wanted" → one of each, so the rules (written for one person) know them. */
const singular = (title: string) => title.replace(/\b(\p{L}{3,}[^siu\W])s\b/giu, '$1');

/** The role itself, without the team or product after a comma, dash or bracket: "Optical Engineer, Communications" → "Optical Engineer". */
export function coreRole(title: string): string {
  return (title.split(/\s*,\s*|\s+[-–—|]\s+|\s*\(/)[0] ?? title).trim();
}

/** Asked of the whole title before the role alone: here what follows the comma, dash or bracket says what the job is. */
/** "Central Sterile Technician", "Flat Rate Automotive Tech": what the technician works on, up to three words before. */
const technicianOf = (words: string, unless = ''): RegExp =>
  new RegExp(String.raw`^(?!.*\b(?:engineer(?:ing)?|sales|software|manager|instructor|teacher|recruiter${unless})\b).*\b(?:${words})(?: (?!technician|tech\b)[\w/&-]+){0,3} tech(?:nician|nologist)?s?\b`, 'i');
/** "Technician" alone is taken for engineering: read from the 1,900 kinds of technician filed there (decisions/327). */
const TECHNICIANS: Array<[Field, RegExp]> = [
  ['healthcare', technicianOf(String.raw`hospital services|rehab(?:ilitation)?|treatment support|residential treatment|central sterile|steriliz(?:e|ation)|emergency care|ob|alcohol (?:and|&) drug|recovery support|client care|echo(?:cardio\w*)?|cardiac|gi|endoscop\w+|critical care|donor center|community living|vascular|health information|cytoprep\w*|grossing|histo\w*|ihc|central processing|nutrition|developmental disabilit\w+|tomography`)],
  ['trades', technicianOf(String.raw`ase certified|light duty|flat rate|auto ?body|airbrush|recon(?:ditioning)?|detail(?:er|ing)?|state inspection|alignment|automotive|motorcycle|retread|hydro-?blast(?:ing)?|powder coat(?:ing)?|bicycle|mosquito|leak detection|water damage|demolition|hardscape|horticultur\w+|inventory|logistics|shipping|receiving|extrusion|(?:injection|blow) molding|mold|finishing|machine(?! learning| vision)|boiler|chiller|gutter|home services|hvac(?:/r)?|plumbing|water heater|sow|swine|hog|livestock|greenhouse|compactor|porta john|slitter|structured cabling|alarm|reefer|forklift|ipm|industrial electrical|grounds|supply|wire harness|wiring|turnover|packout|slot|arcade|floor ?care|marine|trailer|diesel`, String.raw`|pharmac\w*|surg\w+|lab\w*|medical|clinic\w*|dental|veterinary|sterile|data`)],
  ['it', technicianOf(String.raw`it(?: services)?|pc|deskside|technology support|network operations|telecom\w*|broadband|data center`)],
  ['science', technicianOf(String.raw`biorepository|sample management|wildlife|aquaculture|fish(?:eries)?`)],
  ['education', technicianOf('library')],
  ['admin', technicianOf('administrative|(?:electronic )?document(?: control)?|mail')],
  ['people', technicianOf('human resources?')],
];
const WHOLE_TITLE: Array<[Field, RegExp]> = [
  // "Waymo Driver" is the software that drives.
  ['software', /\bwaymo driver\b|\bdriver (?:refinement|understanding|metrics|evaluation)\b/i],
  // People who teach a health subject at a school or college; a doctor or a hospital's own educator stays in healthcare.
  ['education', /^(?!.*\b(?:physician(?! assistant)|doctor|hospitalist|surgeon|chief|\w+ologist|attending|residency)\b)(?=.*\b(?:professor|faculty|lecturer|adjunct|instructor|tutor)\b).*\b(?:nursing|nurse aide|cna|medical (?:assist\w*|laborator\w*|billing|terminology|radiograph\w*)|(?:physical|occupational|respiratory) therapy|physician assistant studies|psychology|biology|health sciences?|dental (?:hygien\w*|assist\w*)|radiologic technology|sonography|surgical technology|phlebotomy|veterinary tech\w*|pharmacy tech\w*|paramedic|ems)\b/i],
  ['education', /\b(?:elementary|middle|high) school\b.*\b(?:instructor|college counselor)\b|\bcollege counselor\b|\bcounselor @ ingenius\b|\b(?:classroom|educational|instructional) assistants?\b|^(?!.*\b(?:behaviou?r\w*|security|legal|library|therap\w*|peer specialist)\b).*\bpara-?(?:professional|educator)s?\b|\bextended care staff\b/i],
  ['hospitality', /^recreation (?:assistants?|aides?|attendants?|leaders?)\b/i],
  ['healthcare', /\bresidential shift (?:supervisor|lead|manager)/i],
  // "Shift Lead" alone is a restaurant's; this one runs a factory's line.
  ['trades', /^(?!.*\b(?:food|kitchen|bakery|restaurant|cook|store|\w*shake)\b)(?=.*\bshift (?:lead(?:er)?|supervisor|manager)s?\b).*\b(?:manufacturing|production|factory|mill|fabrication|assembly|machining|mou?lding|packaging)\b/i],
  ['legal', /\bassociate\b.*\blitigation\b/i],
  ['healthcare', /\bmulti[- ]?modality tech\w*|\bophthalmic photographer\b|\bassistant case manager\b/i],
  ['science', /\b(?:laboratory|lab) (?:test )?chemist\b|^consultant\W+(?:\w+ )?biologist\b/i],
  ['operations', /\bassistant real estate manager\b|\breal estate developer\b/i],
  ['legal', /\blateral partner\b/i],
  ['marketing', /\b(?:medical|financial|legal|technical|patent) translators?\b|\bmedia intelligence\b/i],
  // Found by reading everyday searches.
  ['healthcare', /\borthodontic (?:assistant|aide|tech\w*)\b/i],
  ['education', /\blibrary media (?:specialist|assistant|aide|teacher|clerk|technician|coordinator)\b/i],
  ['hospitality', /\bbart?ista\b/i],
  ['admin', /^\W*scheduler\b.*\bfor\b/i],
  ['operations', /\b(?:airport|ramp|airline)\b.*\bcrew ?members?\b|\bramp (?:crew|agent|service)\b/i],
  ['healthcare', /\banimal care ?(?:taker|giver)\b|^\W*(?:\w+ ){0,2}DVM\b(?!.*\brecruit)/i],
  ['marketing', /\bphotographers?\b.*\bassistants?\b|\btrainee photographers?\b/i],
  // Seen by comparing every job's field with the words of its text.
  ['it', /\bIT (?:(?:support|systems?|infrastructure|network|operations|desktop|field|service) (?:and |& )?){0,2}(?:specialist|engineer|technician|support)\b/i],
  ['security', /^(?!.*\b(?:software|sales|solutions?|support|wi-?fi) (?:\w+ )?(?:engineer|developer|manager)\b)(?:.*\bcyber ?security\b.*\b(?:engineer|architect)\b|.*\bred team(?:er)?\b)|\bretail guard\b|\bpublic safety officer\b/i],
  ['software', /\bdevsecops\b(?!.*\b(?:presales|customer)\b)(?<!\b(?:presales|customer)\b.*)|\bGTM engineer\b/i],
  ['healthcare', /\b(?:ED|ER) [Tt](?:ECH|ech)(?:nician|NICIAN)?\b/],
  ['healthcare', /\blactation consultant\b|\bpeer (?:support|recovery) specialist\b|^\W*resident assistant\b(?!.*\b(?:housing|residen(?:ce|tial) (?:life|hall)|universit\w+|apartments?|leasing|student)\b)/i],
  ['trades', /\bmillwright\b|\b(?:collision|quick lane|low voltage|fiber(?: optic)?|environmental services) (?:\w+ )?tech(?:nician)?s?\b|\btech(?:nician)?s?\b.*\/ ?environmental services\b|\bcmm programmer\b/i],
  ['science', /\barch(?:a)?eolog\w+/i],
  ['hospitality', /\b(?:dog(?:gy|gie)?|pet|puppy) day ?care\b|\b(?:outside|complimentary) services attendant\b/i],
  ['finance', /\bcustod(?:ian|y) operations\b/i],
  ['engineering', /\bconstruction materials? test\w+\b/i],
  ['product', /^(?!.*\b(?:software|web|java|\.net|python|sql|app|full[- ]stack|front|back)\b).*\bproject developer\b/i],
  // Seen by counting every title that names one line of work and was filed under another (DECISIONS 235).
  ['people', /\brecruiters?\b(?!.*\bcare coordinator\b)|\btalent acquisition (?:partner|specialist|manager|lead|coordinator|associate|advisor|director)\b/i],
  [
    'legal',
    /^(?!.*\b(?:sales|account (?:executive|director|manager)|business development|claims|billing|marketing|assistant|secretary|compensation associate|products?|software|engineer|associate director|patient|relations|tax associate|underwrit\w*|operations manager|engagement)\b).*(?:\b(?:attorneys?|lawyers?|law clerks?|law clerkships?|corporate law)\b|\blitigation (?:associate|docket\w*|specialist)\b|\b(?:associate|director of) litigation\b|\bprivacy counsel\b)/i,
  ],
  ['software', /^(?!.*\b(?:test|qa|sdet|data|trainer|instructor|sales|recruit\w*|support|quant\w*|verification|embedded)\b).*(?:^|[^\w+#.])(?:c\+\+|c#|python|java(?:script)?|golang|rust|ruby|scala|kotlin|typescript|php|node\.?js|\.net)(?:[ /]+\w+)? (?:engineer|architect|consultant)s?\b/i],
  ['software', /^(?!.*\b(?:sales|marketing|recruit\w*|manager|qa|test|data)\b)(?:.*\bengineer\w*\b.*\bfull[- ]stack\b|.*\bback end (?:engineer|developer)\b)/i],
  // In Ohio's schools an "Intervention Specialist" teaches special education; a crisis or substance-use one doesn't.
  ['education', /^(?!.*\b(?:crisis|substance|addiction|famil\w*|domestic|violence|youth|peer|behaviou?r\w*|prevention|clinical|communit\w*|abuse|early|juvenile|mental|housing|detox|sud|recovery|street|parent\w*|home|diversion|overdose|medical|therap\w*|social|trauma|suicide|gang|homeless\w*|tenan\w*|eviction|critical|stabilization|child|cognitive|aba|rbt)\b).*\b(?:interventionists?|intervention specialists?)\b|\bassessment designer\b/i],
  ['healthcare', /\b(?:tms|ekg|ecg|eeg|cardiac diagnostics?|electrocardiography|neurodiagnostic|sterile processing|multi-?modality)\b.*\btechs?(?:nicians?|nologists?)?\b|\bmds coordinator\b/i],
  ['trades', /\bfire (?:alarm|sprinkler|extinguisher|suppression)\b.*\btech(?:nician)?s?\b|\boil change\b|\b(?:hotel|building|apartment|resort) maintenance (?:engineer|supervisor)\b|\bmedical courier\b/i],
  ['finance', /\bbanking center\b(?!.*\b(?:assistant to|cleaner|custodian|janitor|security)\b)|\bsales (?:(?:and|&) use )?tax\b/i],
  ['sales', /\bsales\b.*\bdesign consultants?\b|\bdesign sales (?:specialist|consultant)\b|\bconsultant\b.*\bequipment\b.*\bsales\W*$/i],
  // A supermarket's clerks work on its floor: "Online Grocery Pickup Clerk", "Store/Night Clerk", "Drug/GM Clerk".
  ['hospitality', /^(?!.*\b(?:accounting|payroll|office|invoice|data|file|human)\b)(?:.*\b(?:grocery|fuel center|drug|gm|general merchandise|beer|wine|liquor|floral|deli|bakery|dairy|produce|meat|seafood|cheese|natural foods|fine foods|store|price integrity|front end|night (?:crew|stock)|cross[- ]departmental|apparel|fireworks|nutrition center|boh|courtesy|supermarket)\b.*\bclerks?\b|\W*pick-?up clerk\b)/i],
  ['trades', /^(?!.*\b(?:kitchen|retail|food|goodwill|store)\b).*\b(?:stock ?room|store ?room|stock|scale|block|gate|yard|tool ?room|parts room|central supply|supply|materials?|os&d) clerks?\b/i],
  ['healthcare', /\bcrnas?\b|^\W*md pulmonary\b|\binpatient pharmacy\b|\bemergency room (?:director|manager)\b/i],
  ['finance', /\binvestor relations\b(?!.*\b(?:assistant|counsel|attorney|recruiter)\b)/i],
  ['engineering', /\b(?:vp|vice president|head|director),? (?:of )?engineering\b.*\bdata center\b|\bsilicon design\b/i],
  ['admin', /\bdata input\b/i],
  ['trades', /\b(?:auto|automotive|vehicle|car) detail(?:er|ing)? technician\b|\bpool route\b/i],
  ['security', /\b(?:detection|incident) (?:&|and) response\b|\bundercover investigator\b/i],
  ['education', /\bcabin (?:leader|counselor)\b/i],
  ['hospitality', /\bfoodservice (?:worker|aide|associate|attendant|assistant)\b|\blounge attendant\b/i],
  ['security', /\blaw enforcement officers?\b(?!.*\b(?:product|manager)\b)/i],
  ['software', /\b(?:ai|business) process automation engineers?\b/i],
  ['engineering', /\b(?:controls?|plc|industrial|factory|manufacturing|process|robotics|mechanical|electrical|building|laboratory|lab|plant|scada)(?: (?:and|&))? automation engineers?\b|\bautomation (?:and|&) controls? engineers?\b|\broof observer\b/i],
  // "Team Member, Experienced Fabricator / Welder": a factory's word for its people, not a restaurant's.
  ['trades', /^team member\W.*\b(welder|fabricat\w*|machin\w*|warehouse|production|assembl\w*|maintenance|forklift)\b/i],
  ['software', /\bSAP\b.*\b[Aa]rchitect\b/],
  ['it', /\bSAP\b.*\b([Cc]onsultant|[Aa]nalyst|[Aa]dministrator|[Ll]ead)\b/],
  ['education', /\b(assistant|head|volunteer|jv|varsity)\b.*\b(track|soccer|football|basketball|baseball|softball|volleyball|swim|tennis|golf|lacrosse|cross country|wrestling|cheer)\b.*\bcoach\b/i],
  ['healthcare', /\btech(nician|nologist)?\b.*\b(sterile processing|spd)\b/i],
  ['trades', /\bchief engineer\W+(lease|hotel|property|resort|building|apartment)/i],
  // An apprentice technician or inspector learns a trade ("Substation Technician Apprentice"); one in a pharmacy, a lab or IT doesn't.
  ['trades', /^(?!.*\b(engineering|it|network|help ?desk|computer|pharmacy|lab(oratory)?|medical|dental|veterinary|surgical|optic\w*|vet|nail|lash|behavio\w*|x-?ray|radiolog\w*|eeg|patient|data|quality|sound|audio)\b)(?=.*\bapprentice\b).*\b(technician|electrical|inspector|mechanical)\b/i],
  ['healthcare', /\b(front desk|receptionist)\b.*\b(endodont\w*|periodont\w*|orthodont\w*|pediatric\w*|dental|medical|dermatolog\w*|physical therapy)\b/i],
  ['finance', /\banalyst,? accounts? (payable|receivable)\b/i],
  // "Insurance Defense Attorney", "Non-Credit Lecturer", "Lab Analyst": the profession, not the topic before it.
  ['legal', /\b(insurance|tax|financ\w*|securities|credit|claims|loan|audit)\b.*\b(attorney|lawyer|paralegal)\b(?!.*\b(recruit\w*|sales|marketing)\b)/i],
  ['education', /\b(credit|financ\w*|accounting|accountancy|insurance|trading|marketing|sales)\b.*\b(lecturer|professor|adjunct|faculty|instructor|teacher)\b/i],
  ['legal', /\bcourt reporter\b/i],
  ['marketing', /\breporter\b/i],
  ['hospitality', /\b(school|cafeteria) food service\b/i],
  ['healthcare', /\b(dietetic|surgical assistant|multi[- ]?skilled tech\w*|icu)\b/i],
  ['science', /\blab(oratory)? analyst\b/i],
  ['engineering', /\b(water|wastewater|roadway|highway|bridge|structur\w*|civil|environmental|survey) (department|group|practice) manager\b/i],
  ['marketing', /\banalyst relations\b/i],
  ['finance', /\b(investment|equity|credit) (research|risk) (analyst|associate)\b/i],
  ['trades', /\b(general production|manufacturing|assembly|warehouse) (team|crew) member|\b(custodian|custodial|janitor\w*)\b(?!.*\b(teacher|instructor|sales|account)\b)/i],
  ['sales', /\brevenue\b.*\bbdr\b|\bmanager,? account development\b/i],
  // Seen on the first rows of everyday searches: one job under two or three categories, by the word that followed.
  ['security', /\bcyber ?security analysts?\b/i],
  ['it', /^(?!.*\b(?:customer|client|patient|hr|human resources|sales|instructor|trainer|cyber|security|receptionist|store|retail|dealership)\b)(?:.*\b(?:help ?desk|desk ?side support|desktop support)\b|.*\bservice desk (?:\w+ )?(?:analyst|engineer|technician|tech|specialist|support|lead|manager|intern)\b|.*\bIT service desk\b)/i],
  ['trades', /\b(?:mechanical|structural|steel|pipe|ship|instrument|sprinkler|steam)\b[^,|]{0,20}\bfitters?\b|^\W*fitters?\b(?!.*\b(?:tailor|bra|bridal|shoe|orthotic|mastectomy)\b)/i],
  ['trades', /^(?!.*\b(?:instructor|teacher|trainer|training|manager|engineer\w*|sales|software|sap|reliability|intern\w*|it|network)\b).*\bmaintenance\b[^,|]{0,30}\btech(?:nician)?s?\b/i],
  ['engineering', /\bmaintenance engineering manager\b|\bfacilities engineering manager\b/i],
  ['admin', /^(?!.*\b(?:hotel|motel|inn|resort|suites?|salon|spa|fitness|gym|club|restaurant|cashier|security|sales|customer|patient|veterinary|animal|clinic\w*|medical|health\w*|dental|\w*dont\w*|pediatric\w*|therapy|derm\w*|wellness|chiropractic|massage|optometr\w*)\b).*\b(?:front desk receptionist|switchboard operator|front desk operator)\b/i],
  ['trades', /^(?!.*\b(?:sales\w*|software|engineer\w*|buyer|purchas\w*|procurement|inspector|quality|pricing|product|e-?commerce|planner|support|design\w*|3d|accounts?|accounting|finance)\b).*\bparts\b.*\b(?:associates?|advisor|adviser|counter\w*|manager|consultant|stocker|room|runner)\b/i],
  ['healthcare', /\b(?:mri|ct|x-?ray|ultrasound|radiolog\w*|cath lab|nuclear medicine)\b.*\btechnologists?\b/i],
  ['trades', /\bconductor trainee\b|^\W*machine trainee\b/i],
  ['people', /^(?!.*\b(?:software|etl|java|sql)\b).*\bjob developers?\b/i],
  ['legal', /\bpatent (?:prosecution|litigation)\b/i],
  ['marketing', /\bretail (?:media|marketing|creative)\b(?!.*\b(?:sales|engineer\w*|data|analyst)\b)|\bsocial commerce\b/i],
  ['sales', /\bhvac sales\s?(?:person|man|people|rep\w*|consultant)\b/i],
  ['finance', /\b(?:pip|bodily injury|property damage|casualty|claims?|insurance) adjusters?\b(?!.*\b(?:paralegal|recruit\w*)\b)|^(?!.*\b(?:systems?|business|functional|data|sales|crimes?|product|technology|intelligence|software|operations)\b).*\bfinancial\b.*\banalyst\b/i],
  ['trades', /\b(?:grease|septic|drain|sewer|vac(?:uum)? truck) technicians?\b|\bwildland\b.*\b(?:crew\w*|fire\w*)\b/i],
  ['engineering', /\btraffic\b.*\bengineering manager\b/i],
  // Seen among the most common titles that had no category.
  ['sales', /\boutside sales? rep\w*\b|^appointment (?:generator|setter)s?\b/i],
  ['finance', /^(?:senior |sr\.? )?commercial lender\b/i],
  ['healthcare', /\bassistive technology professional\b|\bpractice crd\b|\b(?:outreach worker|house advocate|service navigator|systems navigator)\b(?!.*\b(?:sales|software)\b)/i],
  ['education', /\bspecial ed (?:asst|assistant|aide|teacher|para\w*)\b|\bbus monitor\b/i],
  ['hospitality', /\bcannabis advisor\b|\bdoor attendant\b|\bid checkers?\b|\boutlet team (?:associate|member|leader?)\b|\bcolor blender\b/i],
  ['trades', /^(?:process tech|mixer)(?: (?:i{1,3}|\d))?\s*(?:$|[-–,(])/i],
  ['security', /\bprotective services? officer\b|\boficial(?:es)? de seguridad\b/i],
  // Found by reading 150 jobs picked at random.
  ['software', /^(?!.*\b(?:pre-?sales|sales|data|security|partnerships?)\b).*(?:\b(?:serverless|aws|azure|gcp|cloud) architect\b|\barchitect\b.*\b(?:aws|azure|serverless|kubernetes)\b)/i],
  ['healthcare', /\banimal medicine\b|^(?!.*\b(?:sales|maintenance|cook|chef|dining|server|dishwasher|housekeep\w*|concierge|leasing|marketing|driver|receptionist|director|manager)\b).*\bindependent living\b/i],
  // The people who help someone wash, cook and get by: "Daily Living Specialist", "Early Intervention Service Coordinator".
  ['healthcare', /\b(?:daily|residential|supportive|supported|community|assisted) living (?:specialist|assistant|coach|counselor|associate|staff|worker|aide?)\b|\blife skills (?:specialist|coach|counselor|assistant|worker|trainer|instructor)\b|\bearly intervention\b.*\bservices? coordinator\b/i],
  ['legal', /\bAGC\b.*\b(?:legal|counsel|public sector|litigation)\b|\b(?:associate|assistant|deputy) general counsel\b/i],
  ['support', /^(?!.*\b(?:patient|medical|nurse|sales|clinical)\b).*(?:\b(?:support|contact|call) center (?:representative|agent|associate|specialist)\b|\brepresentative, (?:support|contact|call) center\b)/i],
  ['finance', /\bclaims? (?:representative|examiner|handler)s?\b(?!.*\b(?:medical billing|patient)\b)/i],
  ['trades', /\b(?:truck|trailer|tire|fleet|diesel) technician\b|^delivery (?:assistant|helper)\b/i],
  ['it', /^(?:\w+ )?IT (?:&|and) OT\b|\bproduction support analyst\b/i],
  // Found by comparing every job's category with the words of its text.
  ['science', /^(?!.*\b(?:coordinator|nurse|assistant|physician|recruit\w*|sales|counsel|legal|billing|finance|contracts?|marketing|business development|account\w*|product|software|regulatory|biostat\w*|technical staff)\b).*\b(?:clinical (?:development|trials?)|clinical research (?:scientist|operations)|medical science liaison)\b|\bpost-?doc(?:toral|s)?\b/i],
  ['education', /\bnurs(?:e|ing) instructors?\b/i],
  ['healthcare', /\bpsych(?:iatric)? tech(?:nician)?s?\b|\bcrisis (?:services technician|intervention)\b|\bbehavi?ou?ri?al technicians?\b|\bspecial procedures technologist\b|\bpeer advocate\b|\brefugee resettlement\b|^live-?ins?\b/i],
  ['trades', /^(?!.*\bsales\b).*\b(?:door|paint|detail|kitchen|crane|raw material\w*)\b[^,|]{0,30}\btechnicians?\b(?!.*\b(?:design|r&d|culinary)\b)|\b(?:plumbing|electrical|hvac|roofing) helper\b|\btire (?:service|tech\w*|installer|changer)\b|\bmachine (?:handler|tender)\b|^solder(?:er)?\b|\bground ?hand\b|\bramp (?:crew ?member|agent|worker)\b|\bdiesel tech\b/i],
  ['security', /\b(?:information|cyber) ?security analyst\b|\banalyst, (?:information|cyber) ?security\b|\b(?:digital )?forensics? analyst\b(?!.*\b(?:accounting|financial)\b)|^(?!.*\b(?:engineer\w*|developer|sales|pre-sales|software|account|product|marketing|business development|customer|client|legal)\b).*\b(?:identity (?:and|&) access|law enforcement)\b|\b(?:SecOps|security operations) engineer\b|\boutdoor patrol\b/i],
  ['finance', /^(?!.*\b(?:recruit\w*|software|engineer|product|program|project)\b).*\bfp&a\b|\b(?:budget|fiscal services|fiscal) (?:manager|analyst|director|officer)\b|\bfund (?:services|finance|accounting)\b(?!.*\b(?:engineer|developer|recruit\w*)\b)|\bcash collateral\b|\bCMBS\b/i],
  ['hospitality', /\bpastry\b|\blounge (?:manager|supervisor|attendant)\b|\b(?:complimentary|public(?: area)?) attendant\b|\bpizza (?:staff|maker|cook)\b|\blittle caesars\b|\b(?:food|bar|bag|expo) runner\b/i],
  ['qa', /\bfsqa\b|\bndt (?:tech\w*|inspector|level|company)\b/i],
  ['engineering', /^(?!.*\bdesign).*\blandscape architect(?:ure)?\b/i],
  ['engineering', /\b(?:land|site) development (?:engineer\w*|intern|designer)\b/i],
  ['sales', /\bsecurity (?:business development|sales)\b/i],
  // Jobs posted in Spanish.
  ['healthcare', /\bauxiliar de salud\b|\bcuidador(?:a|es)?\b/i],
  ['sales', /\basesor(?:a|es)? de ventas\b/i],
  ['hospitality', /\bcociner[oa]s?\b|\bmeser[oa]s?\b|\blavaplatos\b/i],
  ['trades', /\b(?:jardiner[oa]s?|obrer[oa]s?|limpiador(?:a|es)?|limpieza|soldador(?:a|es)?|carpinter[oa]s?|chofer(?:es)?|mec[aá]nic[oa]s?|fabricador(?:a|es)?|emplead[oa]s? de producci[oó]n|asistente de producci[oó]n|almac[eé]n|(?:equipo|t[eé]cnic[oa]s?|trabajador(?:a|es)?) de (?:mantenimiento|construcci[oó]n)|supervisor(?:a|es)? de construcci[oó]n)(?![\p{L}])/iu],
];

/** Job function: the core role decides first ("Product Designer, Analytics" is design), then the whole title. */
const MEDICAL = /medic|pulmon|physician|doctor|psychiatr|surg|clinic|health|patient|ologist|hospitalist|\bDO\b|locum|an(?:a)?esth|pediatr|urgent care|family|internal|\bPA\b|\bNP\b|\bRN\b|hospital|care\b|scribe|obstetric|gyn|dermat|^\W*MD\s*(?:$|[,/(|]|[-–—] )/i;
/** Short forms the rules have no use for: "ASST STORE MGR", "Store Mgr", "Lead Sterile Proc Tech", "General Manager6013". */
const LONG_FORM: Array<[RegExp, string]> = [
  [/\bmgr\b\.?/gi, 'manager'],
  [/\basst\b\.?(?= (?:store |general |shift )?(?:manager|mgr))/gi, 'assistant'],
  [/\bsupv\b\.?/gi, 'supervisor'],
  [/\bproc tech\b/gi, 'processing technician'],
  [/(?<=\p{Ll}{3})\d{3,}(?=\s|$)/gu, ''],
];
const ASSISTANT_MANAGER = /\bassistant (?:general )?manager\b(?: (?:trainee|in training))?(?: [12]\b)?/i;
const SHORT_FORM = /\b(?:mgr|asst|supv|proc)\b|\p{Ll}\d/iu;
const inFull = (title: string): string => (SHORT_FORM.test(title) ? LONG_FORM.reduce((t, [re, to]) => t.replace(re, to), title) : title);

/**
 * A second look at a category, by what else the title says. Found on Dec 25 2026 by comparing each title's words with the
 * words of every other category: "Healthcare Account Executive" sells, a "Heavy Equipment Mechanic, 1st Shift, PTO &
 * Benefits" isn't in people work, and an "Engineer - Embassy Suites by Hilton" fixes the building.
 */
const HOTEL = String.raw`\b(?:hotel|hilton|doubletree|embassy suites|waldorf|marriott|hyatt|sheraton|westin|fairfield|springhill|hampton inn|resort)\b`;
/** "D365 Business Central Consultant", "SAP Functional Consultant": they set up a company's software. */
const BUSINESS_SYSTEMS = /^(?!.*\b(?:sales|account|finance|payroll|recruit\w*|trainer|driver)\b).*(?:\b(?:D365|dynamics 365|business central|netsuite|SAP|workday|salesforce|servicenow)\b.*\b(?:consultant|architect|administrator|admin|developer)\b)/i;
/** "AML Analyst", "KYC Operations Associate": they check customers for money laundering, as "AML Investigator" does. */
const MONEY_CRIME = /^(?!.*\b(?:project|program|sales|account executive|data|technology|engineer|fraud|audit\w*)\b).*(?:\b(?:AML|KYC)\b|\bcustomer due diligence\b)/i;
/** "Hair Stylist or Hair Designer", "Hair Color Bar Assistant, Licensed Cosmetologist". */
const HAIR = /\bhair (?:stylist|designer|assistant|color)\b|\b(?:licensed|master) (?:cosmetologist|a?esthetician)\b|\bcosmetology apprentice\b/i;
const SECOND_LOOK: Partial<Record<Field, Array<[Field, RegExp]>>> = {
  support: [
    ['healthcare', /\b(?:peer|recovery|family|shelter|residential|caregiver|care|community living) support (?:specialists?|staff|worker|counselor)\b/i],
    // Someone who keeps scanners running at hospitals, not a help desk.
    ['engineering', /\bservice engineer\b.*\b(?:CT|MRI|PET|x-?ray|ultrasound|imaging|conveyor)\b/i],
    // Keeps a company's own programs running; "Assembly Production Support" is a factory's.
    ['it', /^(?!.*\b(?:assembly|DSP|manufacturing|plant|line)\b).*\b(?:production|application) support (?:engineer|specialist|analyst|technician)\b/i],
    ['education', /\bstudent support (?:specialist|coordinator|advisor|counselor)\b/i],
  ],
  engineering: [
    ['trades', /\btires? (?:&|and) battery\b|^(?:train|locomotive) engineer\b|\bproduce inspector\b/i],
    ['design', /\bmanager\b.*,\s*product design$/i],['healthcare', /\belectrophysiology tech\w*/i], 
    ['admin', /^back office technician\b/i],
    // Nothing in the title says engineering: a dealership's "Entry Level Technician", a crane service's "Senior Technician".
    ['trades', /^(?!.*(?:engineer|\btest|design|materials|electr|survey|avionic|control|instrument|propulsion|\blab|research|hardware|\brf\b|harness|starship|falcon|starlink|dragon|robot|semiconductor|investigat|geotech|\bcmt\b|inspection|commissioning|science|optic|laser|process|network|data|software|\bIT\b|audio|video|\bAV\b|sound|stage|broadcast|x-?ray|monitor|cardio|steril|polysom|pharmac|urodyn|clinic|sample|chemi|structur|safety|quality))(?:(?:senior|sr\.?|lead|entry[- ]level|certified|experienced|general|site|field|bulk|crane|wastewater|water|distribution) )*technicians?(?: (?:I{1,3}|IV|[1-4]))?\s*(?:$|[-–,(|@\/])/i],
    ['trades', /\bupholstery\b/i],
    ['trades', /\b(?:lawn|turf|mowing|kennel|floor clean|tank cleaning|industrial cleaner)\b.*\btechnician\b|\btechnician\b.*\btank cleaning\b/i],
    ['it', /^(?!.*\b(?:geographic|security)\b).*\b(?:IS (?:support )?technician(?! (?:SMS|LDAR))|information systems (?:architect|engineer|technician)|IS architect|enterprise information systems)\b/i],
    ['it', /^(?!.*\b(?:security|information assurance|gtm|partner|sales|cloud development|power|mechanical|electrical|cable|cabling|starlink|satellite|rail)\b).*(?:\b(?:windows|citrix|vmware|intune|end-?point|active directory|virtual desktop|desktop|load balanc\w+|elastic ?search|servicenow|sharepoint|office 365|m365|network(?:ing)?)\b.*\b(?:engineer|architect|technician)\b)/i],
    ['healthcare', /^(?:per diem )?technician echo\b|^rad(?:iology)? technologist\b|\bspec(?:ial)? proc(?:edures?)? tech/i],
    ['qa', /\binspector, incoming quality\b/i],
    ['trades', /\btechnician\/ ?mechanic\b|\bdistribution technician\b|\btechnician\b.*\bapartments\b/i],
    ['operations', /\bglobal supply manager\b/i],
    ['people', /\bpersonnel technician\b|\bworkforce development\b/i],
    ['software', /\b(?:aws|azure) infrastructure\b|\bpalantir\b/i],
    ['design', /\binterior designer\b/i],
    ['it', /\bnetwork infrastructure technician\b|\bavaya\b/i],
    ['security', /\bvulnerability management\b/i],
    ['it', /\b(?:desktop|hardware) support\b|\bAV events\b|\b(?:cloud|aws|azure) (?:administrator|system operations)\b/i],
    ['security', /\bnetwork security\b/i],
    ['healthcare', /\bsecretary\/technician\b|\bcat scan\b|\b(?:ob\/gyn|cv interventional|nuclear med\w*|accessioning)\b.*\btechnolog\w+|\bcath?\.? lab\b|\bcast technician\b|\btechnician,? cna\b|\bcomputed tomography\b/i],
    ['trades', /\b(?:pre-owned|used) cars?\b.*\btech|\btechnician\W+used cars\b|\b(?:heavy|main|express)(?: line)? (?:\(?lube\)? )?technician\b(?=.*\b(?:lube|dealership|auto\w*|specialties)\b)|\blube\b.*\btechnician\b|\bhandy(?:man|person)\b|\bdriver\/technician\b|\bsnow removal\b|\bwaste removal\b|\bspray technician\b|\breturns technician\b|\b(?:laser|saw) operator\b|\belectrical installation \(|\bmechanic\/technician\b|\b(?:cnc|lathe)\b.*\btechnician\b/i],
    ['software', /\b(?:atlassian|react native|kubernetes|adobe aem|bare metal|ai[- ]native)\b/i],
    ['support', /\bclient support technician\b/i],
    ['legal', /\bcivil rights\b|\btitle ix\b/i],
    ['admin', /\bcivil court\b/i],
    ['trades', /\btechnician,? automotive\b|\bpit (?:pre-)?pm technician\b/i],
    ['qa', /\b(?:receiving|incoming) (?:quality )?inspect(?:or|ion)\b/i],
    ['healthcare', /^\W*(?:\w+ ){0,5}technician[ ,–-]+(?:I{1,3} )?[-–]?\s*(?:pharmacy|non[- ]invasive|central sterile|gastro\w*|urodynamics|video monitoring|clinical)\b/i],
    ['trades', /^\W*technician(?: (?:I{1,3}|[1-4]))?\s*[-–,(]\s*(?:service|mitigation|pest|fire sprinkler|chiller|plumbing|subaru|commercial truck|rescue tools|lawn|\w+ (?:masters )?(?:turf|lawn)|.*\blawn\b|maintenance|facilities|foundry|production|coater|airframe|field installation)\b/i],
    ['hospitality', HAIR],
    ['it', /\bdesk ?-?side\b/i],
    ['trades', /\b(?:lube tech\w*|oil changers?|automotive|emissions?|vehicle)\b.*\binspector\b|\bstate inspector \(emissions/i],
    ['security', /\b(?:property ?(?:(?:&|and|\/) ?)?)?evidence (?:technician|custodian|clerk|specialist)\b/i],
    ['trades', new RegExp(String.raw`^(?:(?:shift|chief|lead|hotel|assistant chief|flex|maintenance|overnight|weekend) ){0,2}engineer(?:ing manager)?(?:\/houseman)?\b.*${HOTEL}`, 'i')],
    ['healthcare', /^(?!.*\b(?:equipment|engineering|service|automotive|vehicle|driver|gravure|mr\. best)\b).*(?:\b(?:cardiac|cath lab|telemetry|assisted living|radiology|scrub|perioperative|operating room|medication|ultrasound|emergency (?:room|department|technician)|e\.?r\.?|rbt|pre[- ]?analytical|mr|infection prevention|mobility|ccu|critical care|behaviou?r|mammo|stereotactic|imaging|internal medicine|cvt|lvt|rvt|rpsgt|clinic|clinical|dexa|mental health|observation unit|surgery)\b.*\b(?:technicians?|technologists?)\b|\b(?:technicians?|technologists?)\b.*\b(?:cardiac|radiology|scrub|operating room|ultrasound|emergency department|clinical|mental health|observation unit|internal medicine|rbt|er\b|surgery center)\b|\bdiagnostic technologist\b)/i],
    ['trades', /\b(?:maintenance mechanic|heavy equipment (?:operator|mechanic|inspector)|inspector packer|technician mechanic|dent repair|body shop|b-technician|flat rate|draught beer|set-?up technician|painting technician|make-?ready|mold(?:ing)? process technician|railcar technician|epoxy technician|construction equipment|environmental services|evs|grease driver|pump technician|auto(?:motive)? (?:interior )?(?:repair|technician)|machine operator)\b|\btechnicians?\b.*\b(?:machine operator|chrysler|toyota|hyundai|honda|flat rate)\b/i],
    ['legal', /\bcivil litigation\b|\bintellectual property associate\b/i],
    ['security', /\b(?:offensive security|incident response|information (?:assurance|security)|cyber ?security|detection and deception|exposure management|infrastructure (?:and|&) security|endpoint security|intelligence security)\b/i],
    ['software', /^(?!.*\b(?:hardware|manufacturing|controls|robotics|mechanical|electrical)\b)(?:.*\b(?:inference|ai training|applied ai|agentic|agents?|identity|mobile app|mobile payments|graph|ruby|\.net|python|react|hpc|virtualization|orchestration|forward deployed|(?:partner|forward) deployed|interpretability|search (?:&|and) retrieval|internal tool(?:s|ing)|web|cloud (?:software|migration|\/ server)|perception|power platform|sre)\b[^|]*\bengineer(?:ing)?\b|.*\bengineer(?:ing)?\b[^|]*\b(?:applied ai|\(ai\)|ai platform|agentic|agent platform|\.net\b|python\b|react\b|\(sre\)|cloud software|search (?:&|and) retrieval|member of technical staff|mobile payments|ai (?:&|and) internal))/i],
    ['qa', /\bquality (?:control )?(?:inspector|engineer|manager|assurance)\b|\bnon[- ]destructive testing\b/i],
    ['support', /\bcustomer success\b|\bdispatcher\b.*\bcustomer\b/i],
    ['sales', /\b(?:commercial )?solutions engineering\b/i],
    ['it', /\b(?:support desk engineer|it infrastructure)\b/i],
    ['education', /\bdean, college\b|\bsummer camp\b/i],
    ['hospitality', /\broom attendant\b/i],
    ['people', /\brecruitment manager\b/i],
    ['data', /\bdata analyst\b/i],
    ['software', /^(?!.*\b(?:wafer|manufacturing)\b).*\b(?:backend|forward-deployed|software engineering|big data|full[- ]stack|ai platform)\b/i],
    ['it', /\b(?:cisco|splunk|unix|linux system\w*|network (?:architect|automation|and desk)|systems administrator|oracle administrator|computer and information systems)\b/i],
    ['healthcare', /\b(?:molecular technologist|technologist, mri|emergency (?:credentialed )?technician|electrophysiology technician|technician, monitor|him technician)\b/i],
    ['qa', /\bmetrology tech\w*|\bquality control\b.*\b(?:inspector|technician)\b|^inspector\W+\d(?:st|nd|rd) shift\b/i],
    ['trades', /\b(?:molding technician|plumber|machine shop|transmission and ev|tire lead|technician cdl|gate technician|door installers?)\b/i],
    ['hospitality', /\b(?:linen technician|hardware clerk|assistant store manager|store manager|stretch technician)\b/i],
    ['legal', /\bcounsel\b/i],
  ],
  healthcare: [
    ['education', /\bafter ?school (?:lead |program )?counselor\b/i],
    ['people', /\b(?:doctor|clinician|physician|caregiver) (?:sourcer|recruiter|recruitment)\b/i],
    ['trades', /\blawn care\b|\bwastewater\b|\bpharmacy machine operator\b/i],
    ['hospitality', new RegExp(String.raw`^(?=.*\b(?:room attendant|housekeep\w+|front desk|barista|cook)\b).*${HOTEL}|\bpharmacy front counter\b`, 'i')],
    ['trades', /\b(?:plant|equipment|materials?|systems?) subject matter expert\b|\bbaggage handling\b|\baircraft recovery technician\b|\bcommercial cleaning\b|\bmulti-skilled technician\b|\bservice attendant\b.*\b(?:gmc|buick|ford|toyota|honda|chevrolet|nissan|hyundai|kia|subaru|dealership)\b|\bplant operator\b.*\bmedical waste\b|\bmotor oil\b/i],
    ['engineering', /\bconstruction materials\b/i],
    ['education', /^(?!.*\b(?:mental|behavioral|substance|clinical|licensed clinical|rn)\b).*(?:\b(?:academic|before and after school(?: academy)?|after school\S*(?: age)?) counselor\b|\bresidential counselors?\b.*\b(?:dance|summer|camp)\b|\b\d\d-\d\d\b.*\bcounselor\b|\baide\b.*\bhard of hearing program\b|\badjunct\b)/i],
    ['legal', /\bintake specialist \(law firm\)|\blaw fellow\b/i],
    ['sales', /\bkey account exec\w*|\b(?:manager, )?solutions engineer \(|\bdirector, regional sales\b|\bdistrict manager, enterprise\b|\benterprise gtm\b/i],
    ['finance', /\bfinancial controller\b|\bhealthcare finance\b|\bdirector, financial operations\b/i],
    ['marketing', /\bpublic relations\b|\bitem writer\b|\blesson editor\b/i],
    ['software', /\bforward deployed (?:engineer\w*|strategist)\b/i],
    ['data', /\bapplied science\b(?=.*\bdigital\b)|\bmachine learning\b(?!.*\b(?:nurse|rn)\b)/i],
    ['security', /\bcyber ?security\b/i],
    ['it', /\bhealthcare mdm\b|\boracle cloud\b/i],
    ['support', /\bveterinary customer service\b|\bhealthcare customer service\b|\bbranch customer service\b|\bclient success manager\b/i],
    ['admin', /\bgovernment badging\b/i],
    ['sales', /^(?!.*\b(?:optician|nurse|rn|physician liaison|therapist)\b).*(?:\baccount executive\b|\bbusiness development (?:representative|executive|manager)|\bbusiness development \(|\bsales (?:executive|representative|engineering|manager|director)|\bdirector, (?:sales|business development)|\bnew logo\b|\bmarket development manager\b|\barea business director\b)/i],
    ['education', /^(?!.*\b(?:nurse|therapist|health|clinical|mental|licensed|substance|rn|lpn|behaviou?r)\b).*(?:\bcounselors?\b.*\b(?:child ?care|school[- ]age|(?:before|after)[- ](?:&|and|school)|camp)\b|\b(?:camp|dance|site)\b.*\bcounselors?\b)|\bcounselors? - (?:school[- ]age|preschool) child care\b|\brecess aide\b|\bcollege counseling\b|\bearly learning center\b|^dean\b/i],
    ['product', /\bproduct manager\b|\bdigital product management\b/i],
    ['software', /\bchief technology officer\b|\bmigration engineer\b|\baem technical lead\b/i],
    ['marketing', /^(?!.*\b(?:liaison|nurse|rn)\b).*\b(?:marketing|marketer|advertising|press officer|demand generation|creative strategist|social media)\b/i],
    ['legal', /\b(?:government relations|external affairs|health policy|associate gc|criminal defense|general liability|business immigration)\b/i],
    ['finance', /\b(?:accounts receivable|cash posting|transaction advisory|assurance (?:experienced|senior|manager)|practice finance)\b/i],
    ['support', /\bcustomer success\b/i],
    ['trades', /\b(?:trailer repair|service attendant - mercedes|driver class [ab]|cnc operator|healthcare construction|equipment delivery)\b/i],
    ['operations', /\b(?:property caretaker|chief of staff|supply chain|commercial strategy|commercial insights|strategy (?:&|and) operations)\b/i],
    ['engineering', /\bjob captain\b|\bproject architect\b/i],
    ['sales', /\b(?:sales consultant|therapy consultant|(?:surgical|vascular|orthopedic) territory manager|territory business manager|gtm solution|rare disease sales|national accounts)\b/i],
    ['design', /\bhealthcare (?:planning (?:&|and) design|design specialist)\b|\bdesign professional\b/i],
    ['legal', /\bimmigration case manager\b|\(employment law\)/i],
    ['hospitality', /\b(?:room service|casino service|outside service|cleaning services) attendant\b/i],
    ['trades', /\b(?:lathe operator|utility operator|shuttle driver)\b|\bpart time service attendant\b/i],
    ['education', /\bchildcare counselor\b/i],
    ['finance', /\binternal audit manager\b|\bcollections specialist\b|\bthird party collector\b/i],
    ['it', /\bchief information officer\b/i],
  ],
  admin: [
    // Who plans the day at a home for older people, and who helps them through it.
    ['healthcare', /\bresident (?:engagement|lifestyle|life|program|enrichment)\w* (?:assistant|coordinator|aide|associate)\b|\bresident assistants?\b.*\bmed(?:ication)? ?(?:tech|aide)|\bpersonal services assistant\b/i],
    ['hospitality', /\bfr(?:o)?nt end lead\b|^store assistant\b/i],
    ['hospitality', /\b(?:meat|produce|seafood|bakery|grocery|prepared foods)\b.*\bteam leader\b|\bpersonal training lead\b/i],
    ['it', /\bsys admin\b/i],
    // Shipments, stock and forklifts, not office work.
    ['operations', /\bmaterials? coordinator\b(?!.*\bmarketing\b)/i],
    ['healthcare', /\b(?:habilitation|reproductive health|shelter|shelter resident) assistant\b|^(?:per diem )?technical assistant - MRI\b|^(?:substitute )?health assistants?\b|\bathletics? trainer\b/i],
    ['trades', /^paint assistant\b/i],
    ['hospitality', /\b(?:life ?)?cafe assistant\b|\bassistant (?:dietary|culinary|beverage) manager\b|\bbeverage receiver\b|\breceiver\b.*\b(?:lounge|nightclub|new york)\b|\bdeli assistant\b/i],
    ['trades', /\b(?:body|automotive|collision repair|machine) shop assistant\b(?!.*\breceptionist)|^shop assistant\b|\bhazardous waste\b/i],
    ['hospitality', /\bbar (?:&|and) grill\b|\bcafeteria manager\b/i],
    ['healthcare', /\b(?:rehabilitation|blood bank) coordinator\b/i],
    ['education', /\bparaprofessional\b/i],
    ['finance', /\binvestment banking\b/i],
    ['operations', /\(ESH\)|\(EHS\)/i],
    ['hospitality', /\bassistant team leader\b.*\bpopshelf\b|^\W*assistant team leader\W*$/i],
    ['healthcare', /\b(?:residential|group home) (?:\w+ )?house manager\b/i], ['hospitality', /\b(?:front|back) of (?:the )?house\b|\bcoffee ?house\b/i],
    ['trades', /^(?!.*\b(?:restaurant|house|new york|miami|las vegas|real estate|assistant|coordinator)\b)(?:.*\b(?:shipping|inventory|warehouse|grocery|night|lead|store|retail)\b.*\breceiv(?:er|ing)\b|.*\breceiv(?:er|ing) (?:clerk|associate|team member|specialist|operator|lead)\b|\W*receiver(?: [-–(].*)?$)/i],
    ['hospitality', HAIR],
    ['healthcare', /\bcertified nu\w*sing assistants?\b|\bregistered nurse\b|\(rn\)|\b(?:physical|occupational) ?therapist\b|\boptometry technician\b|\bimaging assistant\b|\blanguage pathology\b/i],
    ['engineering', /\bbridge inspection\b/i],
    ['education', /\bnann(?:y|ies)\b|\bteachers?\b(?! retirement)|\b(?:before|after)[- ](?:&|and|school)\b|\bhead start\b|\bmontessori\b|\bschool[- ]age care\b/i],
    ['finance', /\baccounts payable\b|\b(?:of lending|, portfolio management)\b/i],
    ['hospitality', new RegExp(String.raw`^(?=.*\b(?:front office|banquets?|steward|recreation|serving|housekeeping|hospitality)\b).*${HOTEL}|\bbanquets? assistant|\bprepared foods manager\b|\bma[iî]tre\b`, 'i')],
    ['trades', /\b(?:shipper|craftsman|production line|aircraft painter|laborer)\b/i],
    ['it', /\b(?:it infrastructure|noc|endpoint) administrator\b/i],
    ['marketing', /\b(?:digital media|major gifts|news director)\b/i],
    ['people', /\btotal rewards\b/i],
    ['engineering', /\belectrical engineer\b/i],
    ['sales', /\binside sales\b/i],
    ['healthcare', /\bcertified nurses? assistants?\b|\blicensed social worker\b|\bmanager, rn\b/i],
    ['people', /\bpeople (?:and|&) culture\b|\bhuman resources\b(?!.*\b(?:office of|division)\b)/i],
    ['trades', /\bcnc assistant\b|\bflexo\b|\binventory control\b.*\bshift\b/i],
    ['hospitality', /\bfront end manager\b|\bstore manger\b|\bbell clerk\b/i],
    ['finance', /\baccounts receivable\b|\bloan operations\b/i],
    ['security', /\(rmf\)|\bsecurity officer\b/i],
    ['it', /\bit systems admin\b/i],
    ['education', /\bassistant dean\b/i],
    ['operations', /\(hse\)/i],
  ],
  people: [
    // Kohl's "Early Talent - 2027 - D63 San Francisco Bay - Store Leadership Trainee" runs a store.
    ['hospitality', /\bstore (?:leadership|management|manager) (?:trainee|intern)\b/i],
    ['sales', /\bbenefits producer\b/i],
    ['healthcare', /\brecruiting\b.*\bcaregivers\b/i],
    ['trades', /\bbody shop manager\b/i],
    ['legal', /\bworkers['’]? compensation\b.*\blitigation\b/i],
    ['data', /\bpre-training\b/i],
    ['trades', /^(?!.*\b(?:human resources?|hr generalist|recruit\w*|talent|trainer|benefits technician|hiring)\b).*\b(?:mechanic|welder|driver|technician|operator)\b/i],
    ['healthcare', /\b(?:youth care worker|direct care|caregiver)\b(?!.*\b(?:recruit\w*|talent)\b)/i],
    ['education', /\bpreschool\b|\btutor\b/i],
  ],
  hospitality: [
    ['healthcare', /\bfront desk\b.*\b(?:surgery|clinic|medical|dental)\b(?!.*\bkennel\b)/i],
    ['engineering', /\bgeotechnical\b/i],
    ['healthcare', /\bcare manager\b/i],
    ['trades', /\bmolding\b/i],
    ['marketing', /\bgood housekeeping\b/i],
    ['sales', /\benterprise AE\b/i],
    ['admin', /^front office manager\b(?=.*\b(?:engineering|department|college|school)\b)|\bhousehold manager\b/i],
    ['sales', /\bdealer development manager\b|\bfragrances? (?:counter manager|brand expert)\b/i],
    ['design', /\bstudio manager,? architecture\b/i],
    ['science', /\bscientific computing\b/i],
    ['trades', /\benvironmental remediation\b|\bhazardous waste\b|\bbrewer lead\b/i],
    ['people', /\blearning (?:&|and) development\b/i],
    ['product', /\bAI outcomes\b/i],
    ['data', /\bshopper insights\b/i],
    ['healthcare', /\b(?:residential|group home) (?:\w+ )?house manager\b/i],
    ['it', /\bit infrastructure\b/i],
    ['qa', /\bquality manager\b.*\bserver\b/i],
    ['admin', /\boffice administrator\b.*\b(?:injury|law|legal)\b/i],
    ['trades', /\bsteel service center\b|\bcnc\b/i],
    ['sales', /\bautomotive retail consultant\b|\bautomotive industry\b|\benterprise gtm\b/i],
    ['healthcare', /\bcase manager\b/i],
    ['qa', /\bfood safety (?:&|and) quality\b|\bquality (?:&|and) food safety\b|\bquality (?:control )?manager\b/i],
    ['security', /\b(?:security officer|parking enforcement officer|access control officer|guest safety officer)\b/i],
    ['marketing', /\binfluencer\b|\bpaid search\b|\bmedia activation\b/i],
    ['software', /\bchief technology officer\b/i],
    ['operations', /\bchief (?:executive|operating) officer\b/i],
  ],
  trades: [
    ['it', /\bfunctional lead\b.*\bsystems?\b/i],['hospitality', /\b(?:conference|banquet) services? (?:supervisor|manager)\b|\bbanquet porter\b/i], 
    ['sales', /\bapartment locator\b|^full-service rental agent\b/i],
    ['support', /\btelephone operator\b|\brental & return agent\b/i],
    ['security', /^SOC operators?\b/],
    ['security', /\bgsoc\b|\bpatrol officers?\b/i],
    ['software', /\b(?:automotive cloud|adas) platform\b/i],
    ['engineering', /\bNVH\b/i],
    ['operations', /\bproperty management coordinator\b/i],
    ['healthcare', /\bchemical dependency\b|\bsubstance use\b|\brecovery support specialist\b/i],
    ['admin', /\b(?:private branch exchange|pbx) operator\b/i],
    ['finance', /\btransaction advisory\b/i],
    ['it', /\bproduction services infrastructure\b|\bit service manager\b|\blevel [12] support\b|\bcyber\b/i],
    ['education', /^(?!.*\b(?:nurse|therapist)\b)(?:school[- ]age|after[- ]school|preschool|childcare after school)\b.*\bteacher\b.*\bdriver\b|\blibrary aide\b/i],
    ['sales', /\bbusiness development (?:representative|manager)\b|\b(?:roofing|solar) (?:pro\b|account executive)|\bstrategic account\b/i],
    ['hospitality', /\bporter\/dishwasher\b|\bhostperson\b|\bservice manager\b.*\b(?:steak ?house|restaurant|f&b)\b|\butility porter\b.*\b(?:banquets?|stewards?|steady extra)\b/i],
    ['design', /\bgraphic artist\b|\bvideo production\b/i],
    ['product', /\bAI risk governance\b/i],
    ['science', /\bscience intern\b|\blife sciences\b|\bdrug substance\b/i],
    ['product', /\bproduct operator intern\b/i],
    ['hospitality', HAIR],
    ['sales', /\boutside sales\b|\bnew logo\b/i],
    ['finance', /\bassurance manager\b/i],
    ['marketing', /\b(?:audio|media) production\b|\blicensed ip\b/i],
    ['healthcare', /\badmitting\b|\bsupported employment\b/i],
    ['engineering', /\bvehicle dynamics\b|\boptical packaging\b|\bfuel cycle\b/i],
    ['it', /\bmanager, it\b|\bdata center hardware\b/i],
    ['support', /\bsuccess specialist\b/i],
    ['hospitality', /\bbar (?:porter|helper)\b|\bma[iî]tre\b|\bnutritional services\b/i],
    ['sales', /\b(?:sales (?:representative|consultant)|\(sales\)|in-home sales|account manager)\b/i],
    ['qa', /\bquality control (?:inspector|manager|representative|technician)\b/i],
    ['marketing', /\b(?:creative|content) production\b/i],
    ['people', /\bhuman resources\b|\bemployee relations\b/i],
    ['software', /\bmember of the technical staff\b/i],
    ['science', /\bmanufacturing scien(?:ce|ces) (?:and|&) technolog/i],
  ],
  finance: [
    ['marketing', /\bmedia (?:trader|buyer|planner)\b/i],
    // A controller of papers, stock or machines keeps no books.
    ['admin', /\bdocument controller\b/i],
    ['trades', /^(?!.*\bcost).*\b(?:inventory|materials?|warehouse) controller\b/i],
    ['qa', /\bquality controller\b/i],
    ['operations', /\b(?:flight|production|traffic) controller\b|\bobserver ?\/ ?controller\b/i],
    ['it', /\bSCADA auditor\b|\bworkstation instructor\b/i],
    ['science', /\bphone enumerator\b/i],
    ['marketing', /\bsocial (?:&|and) influencer\b/i],
    ['support', /\bcustomer success\b/i],
    ['qa', /\bFSQ auditor\b|\bquality (?:\w+ )?auditor\b|\bassembly auditor\b/i],
    ['trades', /\b(?:shipping|stockroom|inventory(?: control)?) auditor\b/i],
    ['legal', MONEY_CRIME],
    ['people', /\bpayroll (?:&|and) (?:human|people)\b|\bhuman resources\b|\brecruiting manager\b/i],
    ['sales', /\binternal sales\b|\baccount executive\b|\bdevelopment representative\b/i],
    ['software', /\bsoftware engineer(?:ing)?\b|\bdata engineering\b/i],
    ['hospitality', /\bbusser\b/i],
    ['legal', /\binsurance defense\b/i],
    ['support', /\bcustomer service representative\b/i],
    ['people', /\bhr\b.*\bpayroll\b|\bpayroll\b.*\b(?:hr|talent)\b|\bhuman resource manager\b|\btotal rewards\b/i],
    ['hospitality', /\bfront desk\b|\bnight (?:relief )?auditor\b/i],
    ['support', /^customer service\b/i],
    ['qa', /\bquality (?:control )?auditor\b|\bsupplier quality\b/i],
    ['education', /\badjunct faculty\b/i],
  ],
  operations: [
    ['healthcare', /\bbehaviou?r(?:al)? consultant\b|\b(?:hospitalist|ob[-/ ]?gyn|anesthesi\w+)\b.*\bdirector\b/i],
    ['trades', /\bfacilities cleaning assistant\b|\bvehicle cleaner\b|\bcar detailer\b|\boperations specialist \(cleaner\)/i],
    ['healthcare', /\b(?:hospitalist|ob-?gyn)\b/i],
    ['engineering', /\b(?:acoustics?|noise)\b(?=.*\b(?:consultant|acoustics?)\b)/i],
    ['healthcare', /\bdirect support professionals?\b/i],
    ['education', /\bearly childhood center director\b/i],
    ['marketing', /\bcreative operations\b/i],
    ['it', /\boracle visual builder\b/i],
    ['trades', /\bdistribution specialist\b/i],
    ['science', /\benumerator\b/i],
    ['education', /\bhead start program\b/i],
    ['hospitality', /\bexpeditor\b(?=.*\b(?:nobu|pizza|beer|grill|restaurant|kitchen|waldorf|resort)\b)|\bgeneral manager\b.*\b(?:marriott|hilton|hyatt|sheraton|westin|hampton inn|springhill|fairfield|courtyard|residence inn|holiday inn|sur la table)\b/i],
    ['healthcare', /\bems\b.*\bmicu\b/i],
    ['sales', /\binside sales\b|\bfleet account rep\w*/i],
    ['engineering', /\bmodeling (?:&|and) simulation engineer\b/i],
    ['it', /\bcloud system operations\b|\(desktop operations\)/i],
    ['security', /\bGRC analyst\b/i],
    ['design', /\bkitchen designer\b/i],
    ['it', BUSINESS_SYSTEMS],
    ['legal', MONEY_CRIME],
    ['hospitality', /\bgift registry\b/i],
    ['healthcare', /\bregistered nurse\b|\bdischarge planner\b/i],
    ['education', /\bbefore (?:&|and) after\b|\bschool[- ]age\b|\btoddler teacher\b/i],
    ['marketing', /\bpaid ads\b/i],
    ['sales', /\bsales associate\b/i],
    ['software', /\bmember of technical staff\b/i],
    ['trades', /\bskilled tradesman\b|\bgeneral helper\b/i],
    ['finance', /\btransaction advisory\b/i],
  ],
  software: [
    ['science', /^member of technical staff\b.*\b(?:\w*biolog\w*|\w*chemist\w*|dmpk|assay|cryo-em|(?:research|applied) scientist|researcher)\b/i],
    ['engineering', /^member of technical staff\b.*\b(?:mechanical|electrical) (?:design )?engineer\b/i],
    ['engineering', /\bwastewater\b|\bstructures engineer\b/i],
    ['healthcare', /\bblood bank\b|\bmed tech lead\b/i],
    ['design', /\btextile\b/i],
    ['trades', new RegExp(String.raw`\bpress brake\b|^engineering manager\W+.*${HOTEL}`, 'i')], ['sales', /\binside sales\b|\bbusiness developer\b/i],
    ['trades', /^(?!.*\bsoftware\b).*(?:\bcnc\b|\bcad\/cam programmer\b)/i], ['engineering', /\b(?:robot(?:ic)?s?(?: welding)?|plc|mechatronics) programmer\b|\b(?:mechanical|facilit(?:y|ies))(?: (?:&|and))? infrastructure engineer\b/i]],
  marketing: [
    ['engineering', /\bcommunications engineering\b/i],
    ['sales', /\bused cars?\b|\bbeauty brand expert\b/i],
    ['people', /\btalent acquisition\b/i],
    ['operations', /\bcommunications cent(?:er|re) dispatcher\b/i],
    ['sales', /\bfragrances? (?:counter manager|brand expert)\b|^vp,? sales\b/i],
    ['software', /\bsoftware development engineering\b/i],
    ['engineering', /\bbattery energy storage\b/i],
    ['hospitality', new RegExp(String.raw`^(?:senior )?(?:catering|event)s?\b.*\bmanager\b.*${HOTEL}`, 'i')],
    ['support', /^(?!.*\b(?:corporate|marketing|media)\b).*\bcommunications operator\b/i],
    ['hospitality', /\bfront desk\b/i], ['software', /\bsoftware engineer(?:ing)?\b/i], ['science', /\bsewage enforcement\b/i], ['engineering', /\bpayload electronics\b|\belectronics technician\b/i]],
  sales: [
    ['people', /\bdirector hr\b|\btalent acquisition\b/i],
    ['software', /\bforward deployed engineer\b/i],
    ['design', /\bvisual display\b/i],
    ['hospitality', /\blocker room\b/i]],
  security: [['hospitality', /\blife guards?\b/i], 
    ['sales', /\bsales engineer\b/i],
    ['science', /^research technician\b/i],
    ['software', /\bsoftware engineer\b/i], ['legal', /\bgovernment affairs\b/i]],
  data: [
    ['software', /^(?!.*\bdata\b).*\((?:jr\.?|sr\.?|junior|senior)? ?software engineer\)/i],
    ['sales', /\binside sales\b/i],
    ['finance', /^(?!.*\b(?:data|analytics engineer|systems?|contract|user|paid|NIH|NAVSEA|specialist|intelligence|product|scientist)\b).*\b(?:M ?& ?A|mergers (?:and|&) acquisitions|corporate development|treasury|strategic finance|corporate finance|asset-backed finance|finance operations|accounting (?:operations|(?:& |and )?reporting)|technical accounting|project accounting)\b/i],
    ['security', /\bmalware analyst\b/i],
    ['engineering', /\bstructural (?:and stress )?analy(?:st|sis)\b|\bdata hall (?:design|build)\w*/i],
    ['security', /\binformation assurance\b/i],
    ['trades', /\blow[- ]voltage\b|\bfiber\b.*\btech/i],
    ['people', /\btalent acquisition\b/i],
    ['it', /\bdata systems administrator\b|\bnetwork systems analyst\b/i],
    ['security', /\bdata loss prevention\b|\battack operations\b/i],
    ['legal', MONEY_CRIME],
    ['legal', /\bcounsel\b/i], ['healthcare', /\bcoding analyst\b/i], ['sales', /\baccount executive\b/i], ['people', /\bpeople (?:&|and) culture\b|\bhr\b/i],
    ['security', /\binformation security\b|\bcybersecurity\b(?!.*\blitigation\b)/i],
    ['it', /\bit service\b|\bsystem administrator\b/i],
    ['qa', /\bquality (?:control|assurance)\b/i],
    ['people', /\bhuman resources\b|\bleave of absence\b|\btotal rewards\b/i],
    ['finance', /\baccounting clerk\b|\baccounts receivable\b/i],
  ],
  education: [
    ['trades', /\bauto care center\b/i],
    // A gym's or a studio's classes, beside its personal trainers.
    ['hospitality', /\b(?:yoga|pilates|zumba|barre|group (?:fitness|exercise)|(?:water|aqua|aqua ?tic) fitness|spin|cycling|kickboxing)\b.*\b(?:instructor|teacher|coach|trainer)s?\b|^(?:lead )?fitness (?:instructor|coach)s?\b|\bpersonal trainer\b/i],
    ['healthcare', /\b(?:ER|ED|tumor|trauma|oncology|outpatient|OPD|cancer) registrar\b|^registrar(?: ?- ?| \()?(?:PRN|rehab|evenings|FT days)\b|\bhealth coach (?:I|II|III|care)\b|^health coach\b|\bspecialist registrar\b/i],
    ['product', /\bagile coach\b/i],
    ['security', /\bschool sentry\b/i],
    ['trades', /\bmotor coach driver\b|\baircraft structures\b/i],
    ['healthcare', /^school[- ]based\W+(?:behavioral|mental) health clinician\b/i],
    ['sales', /\bstrategic accounts\b|\baccount manager\b|\(closer\)|\bexisting business\b/i], ['hospitality', /\bpottery barn\b/i], ['healthcare', /\b(?:speech|language) pathologists?\b|\bspeech[- ]language\b|\badvanced practice provider\b/i],
    ['healthcare', /\bccc-slp\b|\bcoach\b.*\b(?:lcsw|lmft|lpc|lmhc|rn)\b/i],
    ['operations', /\bfranchise (?:business |performance )?coach\b/i],
    ['trades', /\bdriver coach\b/i],
    ['marketing', /\bmajor gifts\b|\btiktok\b/i],
    ['hospitality', /\bsous[- ]chef\b/i],
  ],
  qa: [
    ['engineering', /\b(?:electromagnetic|EMI|EMC|mission systems|space environments)\b.*\btest engineers?\b/i],
    ['engineering', /^(?!.*\b(?:software|automation|qa|sdet|quality|firmware|cloud|inspector)\b).*(?:\b(?:electrical|electronics|propulsion|flight|avionics|battery|hardware|mechanical|structur\w+|vehicle|engine|hvac|rf|antenna|thermal|vibe|fluids|optical|photonics?|robotics|reactor|hvdc|pcb|radar|manufacturing|production|motorized|power|starship|falcon|dragon|starlink)\b.*\btest(?:ing)?\b.*\b(?:engineers?|engineering|engr|technicians?|technologist|tech|specialist|intern)\b|\btest(?:ing)?\b.*\b(?:engineers?|engineering|technicians?|tech|specialist)\b.*\b(?:electrical|electronics|propulsion|avionics|batter(?:y|ies)|hardware|mechanical|vehicle|thermal|fluids|power|hvdc|pcb|starship|falcon|dragon|starlink|reactor|environmental)\b)/i],
    ['education', /\btest center manager\b/i],
    ['hospitality', /\bcosmetology\b/i],
    ['engineering', /\bmaterials? (?:and soils |field )?test(?:ing|er)?\b.*\b(?:technician|intern|inspector|engineer|manager|tester)\b|\bbuilding products materials tester\b/i],
    ['admin', /\btest(?:ing)? (?:center )?administrator\b/i],
    ['healthcare', /\b(?:HIV|STI)\b.*\bcounselor\b|\baddiction\b/i],
    ['engineering', /^(?!.*\bquality\b).*\b(?:welding|batch) (?:& |and )?automation engineer\b/i],
    ['sales', /\bbusiness development manager\b/i],
    ['healthcare', /\binfection preventionist\b/i],
  ],
  product: [
    ['trades', /\bhome delivery lead\b/i],
    ['healthcare', /\bresiden(?:t|tial|ts|ce) programs? (?:director|manager|specialist|supervisor|coordinator)\b|\bpeer program specialist\b|\bprogram (?:manager|director|supervisor|specialist)\b.*\b(?:residential|transitional living|treatment|memory care)\b/i]],
  legal: [
    ['people', /\bhuman resources\b/i],
    ['data', /\bdata scientist\b/i]],
  science: [
    ['trades', /\benvironmental svcs\b/i],
    ['healthcare', /\bcath?\.? lab\b/i],
    ['trades', /\benvironmental services? (?:associate|aide|attendant|worker|tech(?:nician)?)\b/i]],
  design: [
    ['trades', /\bhandler \/ driver\b|^cleaner\b|\bcarpenter\b/i],
    // Those who sell rooms and floors, and those who draw buildings, wires and pipes, not the look of a thing.
    ['sales', /\bhome stylist\b|\bin-home design consultant\b|\bdesign studio (?:spc|specialist|consultant)\b|\bflooring\b|\bdesign sales\b|\bsales (?:design|and design)\b|\bdesign district - client advisor\b|\bdesigner sales\b|\bautomotive design consultant\b/i],
    ['product', /\bproduct management - design\b|\bdirector of product, .*\bdesign\b/i],
    ['engineering', /^(?!.*\b(?:lighting|furniture|upholster\w*|costume|apparel|sportswear|email|web|graphic|brand|creative|exhibits?|jewelry|interior\w*|fashion|textiles?|visual|ux|ui|learning|instruction\w*|signage|energy market)\b).*(?:\barchitect(?:s|ure|ural)?\b(?! ?(?:&|and) design - utk)|\bmake[- ]?ready\b|\b(?:civil|structural|electrical|mechanical|mep|hvac|piping|pipeline|plumbing|bridge|roadway|rail(?:way|road)?|signals?|sewer|(?:storm|waste|drinking )water|earthworks?|site investigation|substation|transmission|distribution (?:system )?design|electrical distribution|power|energy|bess|data centers?|semiconductor|cabling|controls?|automation|i&c|i\/e|ei&c|process|plant 3d|ship|fire protection|life safety|building envelope|cladding|silicon|analog|ic|mask|airflow|reactor|sodium pump|powertrain|machine|bim|revit|autocad|utilities|transportation)\b.*\bdesign\w*\b|\bdesign\w*\b.*\b(?:civil|structural|electrical|mechanical|mep|hvac|piping|gas pipeline|bridge|roadway|rail|sewer|stormwater|wastewater|substation|transmission line|power|energy|bess|data centers?|semiconductor|utilities|nw design|land development|preconstruction|harness|drafter|draftsman|detailer|eit|cad modeling|healthcare design professional)\b|\bNW design\b|\bdesign (?:release|certification|criteria|industrialization|studies|phase|transfer|technicians?|integration|integrator|drafter|and analysis|and construction|& construction|and prototyping|engineer\w*)\b|\bdesign[- ]build\b|\b(?:virtual|physical|structural new|new) design (?:manager|and construction)\b|\bdirector of (?:physical|structural new|virtual) design\b|\bCAD specialist\b|\bcomputer aided design\b|\belectronic design\b|\bconstruction design\b|\burban design\b|\bdesigner\/ ?engineer\b)/i],
    ['engineering', /\bengineer\b.*\belectrical (?:&|and) electronics design\b/i],
    ['engineering', /\b(?:controls|structural|mep|electrical|mechanical|plumbing|piping) (?:revit|cad) (?:designer|drafter)\b|\bcad technicians?\b|\bcad design\/drafter\b/i],
    ['hospitality', HAIR], ['product', /\b(?:construction|landscap\w+) project manager\b/i]],
  it: [
    ['trades', /\baerial application specialist\b/i],
    ['healthcare', /\bprevention specialist\b/i],
  ],
  other: [['security', /\b(?:ballistic missile|strategic bomber)\b/i], ['healthcare', /\belectrophysiology tech\w*/i], 
    ['healthcare', /^(?:AEMT|ARNP|CADA?C|CMHW|LCDC|LPTA|LVT|QMA|RDA|DON)$/],
    ['hospitality', /^(?:wok|dish|prep|GSA)$/i],
    ['admin', /\bbadging\b/i], ['marketing', /\bamazon\b.*\b(?:manager|director|media|advertising|marketplaces?|catalog)\b|\b(?:manager|director),? (?:.* )?\(?amazon\b/i],
    ['healthcare', /\bcoding integrity\b/i], ['sales', /\bsls rep\b/i],
    ['hospitality', HAIR],
    ['hospitality', /\blife guards?\b/i], ['security', /\bM?SOC (?:[Ss]upervisor|[Ll]eader|[Mm]anager)\b/],
    ['legal', MONEY_CRIME],
    ['trades', /\b(?:build|integration|prefabrication|fabrication) (?:supervisor|foreman)\b|\bprefabrication manager\b/i],
    ['healthcare', /^\W*elder (?:associate|assistant|care)\b/i],
    // Parcel companies: who moves the trailers and boxes, and who runs the belts. "Veh Tech" and "PH" are FedEx's own short forms.
    ['trades', /^PH\b.*\bswitcher\b|\b(?:yard|trailer) switcher\b|\bveh(?:icle)? tech\b|\b(?:DC|distribution center) worker\b|^chemical processor\b|\bFPI processor\b|\bintermodal service employee\b|^printer(?: [I1]+)?$/i],
    ['operations', /\b(?:preload|hub|(?:local|twilight|night|sunrise|day) sort|air ramp|ramp|dock) supervisor\b|\bops supervisor\b|\blinehaul\b|^first officer\b|\b(?:DC|distribution center) lead\b/i],
    ['security', /\bwatchm[ae]n\b/i],
    // Shops: frames at Michaels, tags and tills at Dollar General ("Recpricing Lead Assoc-DG MKT"), photos at Walgreens.
    ['hospitality', /^(?:framing|frame|floor) manager$|\bDG MKT?\b|\bfr(?:o)?nt end\b|^photo specialist$|^key (?:team leader|holder)\b|^market associate$|^counter$|\bfresh cuts\b|\bstretch spec\w+/i],
    ['healthcare', /^(?:director|manager|coordinator) of (?:activities|life enrichment|resident (?:life|engagement|programs?))\b/i],
  ],
};

/** What the job gives or asks for, which is not what it is: "Warehouse Associate $17 Hourly plus Benefits", "Sales Representative - Must Have Security Systems Experience". */
const GIVES_OR_ASKS = /(?:\bday (?:1|one)|\bplus|\bwith|\bw\/|\bgreat|\bexcellent|\bfull|\bno|\beligible for|\+|\*|\bsalary and) ?benefits\b(?! (?:admin|analyst|coord|manager|special))|\s*[-–,(] ?must[- ]haves?\b.*$|\s*\([^()]*\b(?:experience|exp\.?|licen[sc]e|degree|clearance|fluency) (?:required|preferred|needed|a plus|a must)\)|\s*\([^()]*\btraining provided\b[^()]*\)|\s+[-–] [^-–()]*\bexperience (?:required|preferred|needed|a plus|a must)$/gi;

/** "Assistant Café Manager", "Assistant Director of Banquets" run a part of the work the title names; "Assistant to the Director" is in the office. */
const HELPS_RUN = /\bassistant (?!to\b|or\b|\/)(?=.*\b(?:managers?|supervisor|director|chief|team lead(?:er)?|lead|chaplain|sommelier)\b)/i;
const IN_THE_OFFICE = /\b(?:administrative|executive|office|family|personal|production|kids|home) assistant\b|\bassistant,? site\b|\bassistant (?:office|unit office|business office|household)\b|\bassistant shift supervisor\b|\bcareer\b|\binitiative\b/i;
function besideTheBoss(title: string): Field {
  if (!HELPS_RUN.test(title) || IN_THE_OFFICE.test(title)) return 'admin';
  const field = fieldOf(title.replace(HELPS_RUN, ''));
  return field === 'other' || field === 'product' ? 'admin' : field;
}
/** At a bank, "Assistant Vice President" is a rank, and nobody's assistant. */
const A_RANK = /(?<!\b(?:executive|administrative|special) )\b(?:assistant|associate) (?=vice[- ]president\b)/gi;

/** "Civil Craft Laborer", "Electrical Journeyman", "Residential Electrical Installer", "Aircraft Structural Mechanic": "civil" or "electrical" names the trade, not an engineer's desk. */
const BY_HAND =
  /^(?!.*\b(?:engineers?|engineering|designers?|drafters?|architects?|project managers?|estimators?|planners?|analysts?|scientists?|instructors?|sales|software)\b).*\b(?:laborers?|installers?|journeym[ae]n|helpers?|mechanic|electricians?|pipefitters?|painters?|assemblers?|packers?|craft operators?|process operators?|autoclave operators?|(?:electrical|mechanical) crew lead|repair crew)\b/i;
export function fieldOf(written: string): Field {
  const raw = written.replace(GIVES_OR_ASKS, '').replace(A_RANK, '').trim() || written;
  const first = fieldRead(raw);
  const second = SECOND_LOOK[first]?.find(([, re]) => re.test(raw))?.[0] ?? first;
  const field = LAST_LOOK[second]?.find(([, re]) => re.test(raw))?.[0] ?? (second === 'admin' ? besideTheBoss(raw) : second);
  if (field === 'engineering' && BY_HAND.test(raw)) return 'trades';
  return field === 'engineering' || field === 'other' ? (TECHNICIANS.find(([, re]) => re.test(raw))?.[0] ?? field) : field;
}
function fieldRead(raw: string): Field {
  const asWritten = inFull(raw);
  // "Sales Associate Bethesda MD", "Shift Lead - Frederick, MD": Maryland, unless something else speaks of medicine.
  const title = /\bMD\b/.test(asWritten) && !MEDICAL.test(asWritten) ? asWritten.replace(/[\s,/(-]*\bMD\b\)?/g, ' ').trim() || asWritten : asWritten;
  for (const [field, re] of WHOLE_TITLE) if (re.test(title)) return field;
  const core = coreRole(title);
  // "Assistant Manager", "Assistant Manager - Taco Shop", "Automotive Assistant Manager": a store or restaurant, unless the rest names other work.
  if (ASSISTANT_MANAGER.test(title)) {
    const rest = title.replace(ASSISTANT_MANAGER, ' ').replace(/^[\s,:|()–—-]+|[\s,:|()–—-]+$/g, '');
    const said = rest ? fieldOf(rest) : 'other';
    return said === 'other' || said === 'admin' ? 'hospitality' : said;
  }
  for (const candidate of core && core !== title ? [core, title] : [title]) {
    for (const [field, re] of FIELD_RULES) if (re.test(candidate)) return field;
  }
  // Company names, places and teams come after the role, so the role is asked first here too.
  const one = singular(title);
  if (one !== title) for (const [field, re] of FIELD_RULES) if (re.test(one)) return field;
  for (const rules of [LAST_RULES, PLAIN_RULES]) for (const candidate of [core, singular(core), title, one]) for (const [field, re] of rules) if (re.test(candidate)) return field;
  for (const rules of [REST_RULES, LEFT_OVER]) for (const candidate of [core, title, one]) for (const [field, re] of rules) if (re.test(candidate)) return field;
  return 'other';
}

/** Not a job: a board's template, or an open invitation to send a resume ("General Application", "Expression of Interest"). */
const PLACEHOLDER =
  /^\W*(default job template|job template|(general|open|spontaneous|speculative|unsolicited) (job |employment |interest )?applications?|general (interest|inquir(y|ies)|applicants?|resume submission)|expressions? of interest|initiativbewerbung|talent (pool|community)|no job posted|(internal )?(employee )?referral application)\b|^\W*(future (opportunities|openings|consideration)|join (us|our team)|other positions|introduce yourself|(?:i would like to )?register (?:my|your) interest\b.*|(employee )?referrals|let us know how you can help|potential applicants?|express interest|opportunistic application|future talent|apply here|general resume submittal|interested in (applying|working with us|joining the team\W+apply here)|share your information with us|add your resume to our database|are you (the talent we['’]re looking for|ready for what is next))\W*$/i;
/** The same invitation anywhere in a title ("Clinical Roles - Join Our Talent Community", "Electrician - Future Openings"). */
const INVITATION = new RegExp(
  [
    String.raw`\btalent (pool|community|network|pipeline|bank)\b`,
    String.raw`\b(candidate|applicant|hiring) pool\b`,
    String.raw`\b(general|open|spontaneous|speculative|unsolicited) (job |employment |interest |candidate |internship |resume )?(applications?|submissions?)\b`,
    String.raw`\bgeneral (employment|(career )?interest|consideration|inquir(y|ies))\b`,
    String.raw`\bexpressions? of interest\b`,
    String.raw`\bfuture ((job|career|employment|teaching|open|role) )?(opportunit(y|ies)|openings?|positions?|roles?|consideration|interest|hiring|vacanc(y|ies))\b`,
    String.raw`\b(don.?t|do not|didn.?t|cannot|can.?t|not) (see|find|seeing|finding)\b.*\b(roles?|jobs?|positions?|openings?|opportunit(y|ies)|vacanc(y|ies)|fits?|looking for|seat)\b`,
    String.raw`\b(submit|send|share|upload|drop)( us)?( a copy of)? your (resume|cv)\b`,
    String.raw`\bresume (drop|bank|submission)\b`,
    String.raw`\bregister your interest\b`,
    String.raw`\binterest form\b`,
    String.raw`\bwait ?list\b`,
    String.raw`\b(employment|job|internship interest) application\W*$`,
  ].join('|'),
  'i',
);
/** Someone who runs a talent pool or a waitlist has a real job. */
const RUNS_ONE = /\b(talent (pool|community|network|pipeline|bank)|general interest|future opportunities|wait ?list|open applications?|general applications?) (\w+ ){0,2}(manager|coordinator|specialist|director|lead|partner|associate|analyst|engineer|developer|reporter|editor|recruiter|administrator|intern)\b|\b(manager|director|head|vp|lead|coordinator|specialist)( of|,) (the )?(talent (pool|community|network|pipeline)|wait ?list)/i;
/** A title that is only a wave: "Join Our Team!", "General Position", "Work With Us". */
const ONLY_A_WAVE = /^\W*(general|(come )?(join|work with) (us|our (team|company|crew|staff))( today| now)?|(general|open) (positions?|openings?|opportunit(y|ies)|hiring|roles?)|open|we are hiring|immediate openings?|(caring|kind|big) hearts (wanted|needed)|interview today( and|,)? start \w+|hiring event( today)?|leave your resume|(?:create|propose|design|invent) your own (?:job|role|position)|\w+\W+template(?:\W*\(copy\))*|\d+ ?weeks?(?:\W*\(copy\))*|(?:future )?(?:internships? (?:inquir(?:y|ies)|opportunit(?:y|ies))(?: at [\w ]+| - all locations)?)|all positions|general (?:job )?(?:postings?|candidates?|opening\W+create your own role)|(?:sales |career )?opportunities|(?:practicum\/)?internship (?:application|opportunit(?:y|ies)))\W*$|^\W*application for employment\W*$|^apply to (?!\w+ing\b)|^\W*(?:20\d\d )?internships? inquiry\b|^\W*call for cvs\b|\b(?:all positions|(?:job|pool) post(?:ing)?)\W*$|\bgeneral \w{2,12} application$|\bif you (?:don['’]?t|do not) see (?:what|the|a)\b|^\W*looking for a new (?:opportunity|job)\?/i;
export const isPlaceholder = (title: string): boolean =>
  ONLY_A_WAVE.test(title) || ((PLACEHOLDER.test(title) || INVITATION.test(title)) && !RUNS_ONE.test(title));

export const FIELD_LABELS: Record<Field, string> = {
  software: 'Software engineering',
  data: 'Data & AI',
  qa: 'QA & testing',
  security: 'Security',
  it: 'IT',
  product: 'Product & projects',
  design: 'Design',
  healthcare: 'Healthcare',
  finance: 'Finance & accounting',
  sales: 'Sales',
  marketing: 'Marketing & content',
  support: 'Customer support',
  operations: 'Operations',
  people: 'HR & recruiting',
  legal: 'Legal & compliance',
  education: 'Education',
  engineering: 'Engineering (non-software)',
  trades: 'Skilled trades & warehouse',
  hospitality: 'Retail, food & hospitality',
  admin: 'Admin & office',
  science: 'Science & research',
  other: 'Other',
};

/** Older people as the customers ("Caregiver, Senior Living"), not a rank. */
const FOR_SENIORS = /(?<=[,–—-] ?)\bsenior(?= programs?\W*$)|(?<=[-–—,(|] ?)\bsenior(?= (?:housing|apartments?|residences?)\b)|(?<=\b(?:help|caring for|caregivers? for) (?:an? )?)seniors?\b|\bsenior(?= (?:relocation\b|(?:move|moving|downsizing|transition) (?:&|and|assistant|specialist|manager|helper|team)\b))|\bsenior(?= care (?:&|and) )|\bsenior(?= (couple|neighbou?rs?|living|citizens?|(?:home |in-home |live-in )?caregivers?|companions?|helpers?|centers?|adults?|community center)\b| clients?\s*(?:$|[-–,()|])| (health|care)\s*($|[-–,;()|]|visits|unit|facility|home|aides?\b|assistants?\b(?! (?:manager|director)))| care partner)|(?<=[-–—,(|] ?)\bsenior(?= services\W*$)/gi;
/** Someone who runs an internship or apprenticeship program is not the intern. */
const RUNS_INTERNS = /\b(interns?(hips?)?|apprentice(ship)?s?|co-?ops?)( (and|&) \w+)?( programs?| education| partnerships?)? (coordinator|manager|director|instructor|specialist|advis[eo]r|supervisor|recruiter|council|committee)\b|\bdirector\b.*\bco-?ops?\W*$/i;
/** "Early Career & University Recruiter", "Senior Program Manager, Intern Experience": the people they look after, not their own level. */
const RECRUITS_EARLY = /\b(?:early (?:career|talent)|new grad(?:uate)?s?|interns?(?:hips?)?)\b[ &,/\w]{0,30}\brecruit(?:er|ing|ment)\b|\brecruit(?:er|ing|ment)\b[ ,–—|(-]+(?:early (?:career|talent)|new grad(?:uate)?s?|interns\b|internships?|intern (?:programs?|experience)|campus)\b|(?<=\b(?:manager|director|lead|coordinator)\s?[,–—|-]\s?)intern(?:ship)?s? (?:experience|programs?)\b/i;
/** "Staff Engineer" is a rank. "Kitchen Staff", "Staff Member" and "Tax Staff" are not. */
const STAFF_RANK = /\bstaff\b(?! (member|nurse|accountant|assistant|writer|professional|attorney|counsel|pharmacist|physician|therapist|auditor|psychologist|psychiatrist|social worker|dietitian|dentist|veterinarian|chaplain|toxicologist))(?=.*\b(engineer(ing)?|scientist|developer|designer|researcher|architect|product|program|tpm|software|data|recruiter|technologist|tester|planner|partner|maker)\b)|\btechnical staff\b|\b(engineer|scientist|developer|designer|manager|analyst)[\s,(–-]+staff\b/i;
/** A grade after the role ("Engineer 3"). Not a shop, a shift or ages ("Store 5", "Shift 3", "K-5", "1:1"). */
const graded = (title: string, digits: string) =>
  !/\b(mid|entry)[- ]level\b|\bbeginner\b|^student\b/i.test(title) &&
  [title, coreRole(title)].some((t) => new RegExp(`(?<=[\\p{L})] )(?<!\\b(site|shift|store|unit|building|location|route|zone|district|area|grade|floor|room|station|region|terminal|phase|team|ages?|post|line|bay|plant|camp|pool|language|plaza|building|suite|floor|bldg?|box|pre-?k|surg|wing|tower|pod|house|season|day|part|week|lot|gate|campus|precinct|ward) )[${digits}]$`, 'iu').test(t.trim()));

/** The unit's level of care, not the nurse's: "RN, NICU Level 4", "Level II Trauma Center". */
const UNIT_LEVEL = /\b(?:nicu|neonatal|nursery|intensive care unit|icu|trauma(?: center)?),? (?:level (?:[1-4]|iv|i{1,3}))\b|\blevel (?:[1-4]|iv|i{1,3}) (?:nicu|neonatal|nursery|trauma)\b/gi;

/** "RN - IV Team", "Oncology & IV Therapy", "LPN, IV Certified": the drip, not a fourth grade. */
const IV_LINE = /\biv(?= ?(?:team|therap\w+|certif\w+|infusion|hydration|nurse|rn|room|prep\w*|compound\w*|start\w*|access|push|drip|lounge)\b)/gi;
/** One posting for every grade, "Technician I to III", "Electrician I, II, III, IV": a beginner may apply too, so no grade is its level. */
const EVERY_GRADE = (() => {
  const to = String.raw`\s*(?:,|to|through|thru|-|–|\/|&|and|or)+\s*(?:(?:or|and|&) )?`;
  const run = (a: string, b: string, c: string, d: string) => String.raw`\b${a}${to}(?:${b}${to})?${c}(?:${to}${d})?\b`;
  return new RegExp(`${run('i', 'ii', 'iii', 'iv')}|${run('1', '2', '3', '4')}(?!['’\\d])`, 'gi');
})();
/** "Junior Golf Leader", "Junior High Teacher": who is taught, not how new the teacher is. */
const FOR_JUNIORS = /\bjunior(?= (?:golf|tennis|pickleball|swim\w*|sailing|ski|high|varsity|league|achievement|olympic\w*|lifeguards?|camp\w*|kindergarten)\b)/gi;
/** In civil engineering a "Staff Engineer" is a graduate working toward the license, not a rank above senior. */
const CIVIL_STAFF = /\bstaff(?= (?:civil|geotechnical|environmental|transportation|traffic|water resources?|land development|roadway|geo-?environmental)(?:[ /]\w+)? engineers?\b)|(?<=\b(?:civil|geotechnical|environmental|transportation|geo-?environmental) )staff(?= (?:engineers?|geologists?|scientists?)\b)/gi;

/** "No experience necessary", "We will train you", "Chef in Training", "Pipefitter Helper", "Registered Nurse Resident": for someone new to the work, whatever else the title says. */
const FOR_BEGINNERS = new RegExp(
  [
    String.raw`\bno (?:prior |previous )?(?:experience|exp)\b(?! (?:with|in)\b)`,
    String.raw`\bwe(?:['’]ll| will)? train(?: you)?\b(?=\W|$)`,
    String.raw`^(?!.*\bbcba\b)(?!.*\bor\b.*\bin[ -]training\b)(?!.*\bin[ -]training\)? (?:coordinator|manager|director|instructor|program)).*\bin[ -]training\b`,
    String.raw`(?<!\b(?:home|kitchen|lead|senior) )\bhelpers?\b(?=\s*(?:$|[-–—,(|/]))`,
    String.raw`\b(?:registered nurse|rn|nurse|teacher|teaching) resident\b|\b(?:nurse|rn|teacher) residency\b(?! (?:coordinator|manager|director|educator))`,
  ].join('|'),
  'i',
);
/** Someone who draws buildings, ships or gardens is an architect from the day they are licensed. Of systems, only after years. */
const DRAWS_BUILDINGS = /^(?!.*\b(?:data(?! cent)|integrations?|security|software|cloud|platforms?|ai|martech|enterprise|solutions?|systems?|networks?|technology platforms?|infrastructure|salesforce|servicenow|sap|oracle|aws|azure)\b)(?:(?:project|registered|licensed|interior|landscape|naval|healthcare|design|production|staff|experienced|intermediate|licensed interior|associate landscape|associate|bim|job) )*architects?(?: (?:i|ii|1|2|jr\.?)\b)?(?=\s*(?:$|[-–—(|/;:]|,|with\b|at\b))/i;

/** "Lead Teacher", "Lead Infant Teacher": the teacher of the room, not someone who runs a team. */
const LEAD_TEACHER = /\blead(?: |\/)(?!an? )(?=(?:[\w/&()’'-]+ ){0,3}teachers?\b(?! (?:trainer|coach|manager|mentor|supervisor|director)))|(?<=\bteacher\W{1,3})lead\b/gi;

/** A controller runs a company's accounting. An assistant, inventory, document or project controller doesn't. */
const HEAD_OF_BOOKS = /^\W*(?:(?:senior|sr\.?|interim|fractional|americas|u\.?s\.?|north america|group|global) )*(?:(?:corporate|financial|finance|plant|regional|division(?:al)?|factory|fund|construction|property|hotel|automotive|dealership|accounting|group|area|site|business unit|commercial|manufacturing|club|resort|hospital|school) ){0,3}(?:controller|comptroller)\b(?!['’]s|.*\b(?:trainer|engineer)\b| (?:engineer|technician|tech|operator|programmer|specialist|clerk|assistant|software|hardware|analyst)\b)/i;
/** Heads of a company, its law or its kitchen whose title has no "director" or "chief" in it. Not their deputies or office. */
/** Runs a school or a part of one; not whoever assists the dean or works in the office. */
const DEAN = /^(?!.*\b(?:assistant to|assistant dean['’]s|dean['’]s|advisor|professor|coordinator|big dean)\b).*\bdean\b/i;
const HEAD_OF_HOUSE = /^\W*(?:(?:senior|sr\.?|interim|fractional|corporate|regional|group|resort|hotel|club|traveling|opening) )*(?:CFO|CEO|COO|CTO|CMO|CIO|CISO|(?:co-?)?founder|general counsel|president|treasurer|executive chef|head chef|chef de cuisine)\b(?!['’]s|\/?(?: (?:intern|assistant|analyst|associate|specialist|office|organization|services|advisory|practice|clinical|reliability|content|brand)\b))/i;

/** "Principal (27/28 School Year)", "Principal, Valverde Elementary", "K-8th Grade Principal": the head of a school, not a senior engineer's rank. */
const RUNS_A_SCHOOL = new RegExp([
  String.raw`\b(?:founding|secondary|elementary|grade) principal\b(?! (?:fellow|engineer|scientist))|\bvice-principal\b`,
  String.raw`^[\W\d]*(?:SY )?principal\W*(?:\(?(?:20)?\d\d\s*[-–/]\s*(?:20)?\d\d\b.*)?$`,
  String.raw`(?:^|: )principal(?: \([^)]*\))?, (?:[\w.'&-]+ )*(?:elementary|academy|(?:middle|high) school)(?: school)?\W*$`,
].join('|'), 'i');
export function levelOf(full: string): Level {
  // A sales "lead" is a person to call, not a rank; a "Jr/Sr" at the end is a school.
  const lined = drawnLines(full).replace(/\bjr\.? ?\/ ?sr\.?(?=\s*(?:$|high\b|middle\b|school\b))/i, ' ');
  const title = (RECRUITS_EARLY.test(lined) ? lined.replace(RECRUITS_EARLY, ' recruiter ') : lined).replace(/\blead (gen(erat(ion|or))?|capture|qualification|management|development)\b/gi, ' ').replace(LEAD_TEACHER, '').replace(FOR_SENIORS, ' ').replace(UNIT_LEVEL, ' ').replace(IV_LINE, ' ').replace(EVERY_GRADE, ' ').replace(FOR_JUNIORS, ' ').replace(CIVIL_STAFF, ' ');
  // A returnship is for people with years behind them who took a break.
  if (/\breturnship\b/i.test(title)) return 'mid';
  // An "Executive Assistant to the Vice President" is no vice president.
  if (/\bassistant to (?!.*\bmanager$)/i.test(title)) return levelOf(title.replace(/\bassistant to .*$/i, 'assistant'));
  if (/\b(interns?(hips?)?|externs?(hips?)?|co-?ops?|summer analyst|summer associate)\b/i.test(title) && !RUNS_INTERNS.test(title)) return 'intern';
  // Hired to learn the job, not to run it yet.
  if (/\b(?:manager|director|supervisor|administrator|leader)[ -]+(?:trainee|in[ -]training)\b|^(?:manager|management) (?:trainee|in training)\b/i.test(title)) return 'entry';
  // "Diesel Technician/Mechanic III - Entry Level", "Accounts Manager (Entry Level)": the title says so itself.
  if (/\bentry[- ]level\b/i.test(title) && !/\b(?:senior|sr|mid|supervisor|director|principal|(?:not|non|above|beyond)[- ](?:an? )?entry)\b/i.test(title)) return 'entry';
  if (/\b(assistant|vice|school|deputy) principal\b|^\W*principal\W*$/i.test(title) || RUNS_A_SCHOOL.test(title)) return 'lead';
  // "Manager" in titles that manage an account, a product or a case, not people, is not a leadership role.
  // An "Associate Director" or "Associate Principal" is years in, whatever stands before it ("AI Product Manager, Associate Director").
  if (/\bassociate (?:director|vice president|vp)\b/i.test(title)) return 'lead';
  if (/\bassociate (?:principal|partner)\b/i.test(title)) return 'senior';
  // "Produce Associate Team Leader (Assistant Department Manager)" runs the team when the team leader is out.
  if (/\bassociate (?:store )?team leader\b/i.test(title)) return 'mid';
  if (/(?<!\bnon[- ])\bsupervisory\b/i.test(title)) return 'lead';
  const icManager = /\b(account|product|program|project|case|client|customer success|success|relationship|territory|partner|community|content|campaign|category|channel|marketing|sales|brand|social media|office|property|care|benefits|payroll|release|delivery|implementation|engagement|portfolio|title|claims|business development|partnerships?(?: development)?|partner development|household|sourcing|global supply|contracts|events?|communications|demand generation|proposal|capture|paid (?:media|search|social)|clinical trial|renewals|grants|commodity|analyst relations|(?:government|public|external) (?:affairs|relations)|design phase|project controls|growth|lifecycle|vendor|alliances|curriculum|configuration|(?:sales|revenue|gtm) enablement|deal desk|commissioning)\s+manager\b/i.test(title);
  if (/\b(chief|[aefgrs]?vp|vice president|head of|director|lead|management\/leadership|manager|supervisor|superintendent|foreman)\b/i.test(title) && !icManager && !/\b(assistant|associate)\b(\s+\w+)?\s+manager\b/i.test(title)) return 'lead';
  if (/\b(associate|assistant|deputy) general counsel\b|\blead (?:technical )?(?:product|program|project|proposal|partnerships?|events?|sourcing) manager\b|\bgroup product manager\b/i.test(title)) return 'senior';
  if (HEAD_OF_BOOKS.test(title) || HEAD_OF_HOUSE.test(title) || DEAN.test(title)) return 'lead';
  // Staff, principal and architect are senior individual roles. A fellow or a sales expert is not.
  if (DRAWS_BUILDINGS.test(title.trim())) return /\b(?:junior|jr|associate|i|1)\b/i.test(coreRole(title)) ? 'entry' : 'mid';
  if (/\b(?:junior|jr)\b/i.test(title) && !/\b(?:senior|sr|mid|or|to)\b/i.test(title)) return 'entry';
  if (FOR_BEGINNERS.test(title) && !/\b(?:senior|sr|iii|iv|principal|expert|advanced|or experienced)\b/i.test(title)) return 'entry';
  if (/\b(senior|sr\.?|iii|iv|level [345]|l3|(?<!\b(sales|closing|product|retail|beauty|service|guest|customer|brand|store|environment|culinary|housekeeping|guest experience|service support|member|cruise|home solutions|saddle) )expert|principal|architect|distinguished|technical fellow)\b/i.test(title) || STAFF_RANK.test(title) || graded(title, '345')) return 'senior';
  // These need a degree or license of their own, whatever "associate" means there.
  if (!/\bnew grad/i.test(title) && /\bphysician associate\b|\b(?:dvm|veterinarian|dentist)\W+associate\b|\bassociate or (?:full )?professor\b|\bassociate (?:veterinarian|dentist|orthodontist|optometrist|physician|dean|provost|professor|pastor|(?:general |regional |district |store |branch |restaurant )?manager)\b/i.test(title)) return 'mid';
  if (/\bmid[- ]level\b|^\W*journey(?:man|person|worker|[- ]level)\b|\bjourney(?:man|person|worker|[- ]?level)\b(?!.*\bapprentice)/i.test(title)) return 'mid';
  // A "Postdoctoral Research Associate" has a doctorate.
  if (/\bpost-?doc(?:toral)?\b.*\bassociate\b/i.test(title)) return 'mid';
  if (/\b(new grad(uate)?s?|graduate|junior|jr\.?|entry[- ]level|early career|associate|trainee|apprentice(ship)?|(?<![&+/] ?|\band )i(?! ?[&+/])|level 1|l1)\b/i.test(title) || graded(title, '1')) return 'entry';
  return 'mid';
}

/** "This is not a remote role", "non-remote", "remote work is not available" say the opposite of the words they use. */
const NOT_THAT = /\bif (?:this|the) (?:position |role |job )?is (?:an? )?(?:remote|hybrid)\b(?: (?:role|position|job))?|\b(?:not|isn['’]t|never|no|non)[ -](?:(?:currently|considered|eligible|available|open|suitable|for|to|as|a|an|fully|offered?|offering) ){0,4}(?:desk-based or |virtual(?: or |\/))?(?:remote|hybrid)\b(?:(?: or |\/)(?:remote|hybrid|work[- ]from[- ]home)\b)?(?: (?:job|troubleshooting role|role|position|schedule|work))?|\b(?:remote|hybrid) (?:role|position|schedule|work)s? (?:is|are) (?:not|un)\s?\w+/gi;

/**
 * The way of working a recruiter tags a posting with for LinkedIn: "#LI-Hybrid". Pages drop these codes, so this reads the
 * text as the board sent it. Two different tags say nothing, and "#LI-Remote" isn't taken at its word: GE Vernova puts it on on-site jobs.
 */
export function taggedWorkplace(text: string): 'hybrid' | 'onsite' | undefined {
  if (!text.includes('#')) return undefined;
  const tags = new Set([...text.matchAll(/#\s?LI\s?[-_ ]\s?(hybrid|remote|on-?site)\b/gi)].map((m) => m[1]!.toLowerCase().replace('-', '') as Workplace));
  const [tag] = tags;
  return tags.size === 1 && tag !== 'remote' ? tag : undefined;
}

export function workplaceFrom(locations: string[], text: string, boardSaysRemote: boolean | undefined, told?: 'hybrid' | 'onsite'): Workplace {
  const loc = locations.join(' | ');
  const description = text.replace(NOT_THAT, ' ');
  if (/\bhybrid\b/i.test(loc)) return 'hybrid';
  if (boardSaysRemote || /\bremote\b/i.test(loc)) return 'remote';
  if (told) return told;
  if (/\b(this is a|is a|role is|position is|in a)\s+hybrid\b|\bhybrid (role|position|schedule|work)\b|\b\d\s*days?\s*(a week\s*)?in[- ](the\s*)?office\b/i.test(description)) return 'hybrid';
  if (/\b(this is a|is a|role is|position is|fully|100%)\s+remote\b|\bremote (role|position|first|-first)\b/i.test(description)) return 'remote';
  return 'onsite';
}

const TITLE_HYBRID = /[(\[–—|,/-]\s*hybrid\s*(?:$|[()\[\]/|,–—-]|role\b|position\b|schedule\b|remote\b)|^\s*hybrid\s*[-–—:|]|\([^()]*\bhybrid\s*\)/i;
const TITLE_REMOTE = /[(\[]\s*(?:(?:fully|100%|us|usa) )?remote(?:[ ,/-]+(?:us|usa|u\.s\.|nationwide|united states))?\s*[)\]]|\s[-–—|]\s*(?:fully |100% )?remote\s*$|^\s*remote\s*[-–—:|]\s/i;
/** "(Remote, Contract)", "(Remote in MO)", "(Clinical - Remote)", "Coder-REMOTE", "Advisor | Remote Position", "Rep, Remote (Must Reside in Florida)". */
const TITLE_REMOTE_TOO = new RegExp(
  '[(\\[](?:[^()\\[\\]]*[,/|;:–—-]\\s*)?(?:(?:fully|100 ?%|us|usa) )?remote(?:\\s*[,/|;:–—-][^()\\[\\]]*|\\s+(?:opportunity|position|role|job|work|(?:in|within|from) [^()\\[\\]]*))?\\s*[)\\]]' +
    '|(?:[-–—|:,)]\\s*|\\b(?:us|usa) )(?:(?:fully|100 ?%) )?remote(?: (?:position|role|opportunity|job|in [A-Z]{2}))?\\s*(?:\\((?:must|based|anywhere|us)\\b[^()]*\\)\\s*)?$',
  'i',
);
const REMOTE_LAST = /[\p{L})] REMOTE\s*$/u;
/** Only some of the time, only for some, or not at all. */
const PARTLY = /\b(?:hybrid|on-?site|in[- ](?:office|clinic|person)|partial\w*|partly|occasional\w*|some|days?|or remote|and remote|non[- ]remote|not remote|no remote|remote (?:eligible|option\w*|friendly|possible|sites?))\b|(?<!\b100 ?)% remote/i;
/** "Remote LCSW", "Remote Claims Representative": the kind of work comes right after. "Remote Service Specialist" at a car dealer drives to the customer. */
const REMOTE_FIRST =
  /^(?:fully )?remote (?:(?:evening|licensed|part[- ]time|full[- ]time|temp|bilingual|senior|certified) )*(?:claims|collections|federal contract|LCSW|LMFT|LPC|LMHC|medical (?:director|coder|biller|billing|records)|pharmacist|physician|radiolog\w+|retention|SDR|BDR|sales|ABA|BCBA|board certified|behavior analyst|mental health|(?:weekend )?dietitian|business analyst|customer (?:service|success|support)|therapist|psych\w+|coder|coding|nurse|RN|recruiter|accountant|bookkeeper|tutor|writer|editor|attorney|paralegal|account (?:manager|executive))\b|\bremote,? must (?:be (?:located|based)|reside|live)\b|^(?:work[- ]from[- ]home|wfh)\b(?! (?:flex|option))|[-–—|,:(]\s*(?:work[- ]from[- ]home|wfh)\)?\s*$/i;
/** "- Remote (PST Hours)", "-REMOTE-Full time, Days", "– Remote with Travel", "- Remote in DFW Area", "Epic: Remote, CA". */
const REMOTE_AFTER = /[-–—|:]\s*(?:(?:fully|1099|100 ?%|us) )?remote(?=\s*(?:[(),;:|–—]|-(?!\s?(?:eligible|option|friendly|flex|first|possible))|\.?\s*$|with travel\b|in [a-z]|must\b|role\b|work-|(?:contractor|contract)\s*$))/i;
const titleRemote = (title: string) =>
  /remote|from[- ]home|wfh/i.test(title) && (TITLE_REMOTE.test(title) || (!PARTLY.test(title.replace(/\(\s*days?\s*\)|,\s*days?\b(?! (?:a|per) week)/gi, ' ')) && (TITLE_REMOTE_TOO.test(title) || REMOTE_LAST.test(title) || REMOTE_FIRST.test(title) || REMOTE_AFTER.test(title))));
/** "4 days in clinic, 1 day remote", "50% Remote", "Mostly Remote", "Remote 2 days per week". */
const TITLE_PARTLY = /\b(?:mostly|largely|partly|partially|[1-9]\d ?%) (?:remote|wfh|work[- ]from[- ]home)\b|\b[1-4] days? (?:remote|wfh|work[- ]from[- ]home)\b|\bremote [1-4] days?\b/i;
/** "(Hybrid Waltham, MA)", "(Hybrid; Carolinas)", "Hybrid 2 days - Reston", "- Hybrid in Lee County, FL", "Hybrid BCBA", "Legal Assistant Hybrid". Not "Hybrid Cloud Analyst", nor "Forklift Operator/Driver Hybrid", which is two jobs in one. */
const TITLE_HYBRID_TOO =
  /\bhybrid (?:in|based in|w\/in|within)\b|\(hybrid [^()]*(?:\boffice|[, ][A-Z]{2})\)|\(hybrid;|\bhybrid,? [1-4] days?\b|[-–—|]\s*US hybrid\b|^(?:flex\/)?hybrid (?:BCBA|board certified|mental health|psych\w+|therapist|LCSW|LMFT|clinical assessor)\b/i;
const HYBRID_LAST = /^[^/]*[^/\s,(|–—-],? hybrid\)?\s*$/i;
const TWO_JOBS = /\b(?:driver|operator|mechanic\w*|maintenance|warehouse|veterinary|receptionist|technician|nurse|nursing|RN|cook|server|cashier|coach)\b/i;
const titleHybrid = (title: string) => /hybrid/i.test(title) && (TITLE_HYBRID.test(title) || TITLE_HYBRID_TOO.test(title) || (HYBRID_LAST.test(title.replace(/\bL[PV]N\/L[PV]N\b/i, 'LPN')) && !TWO_JOBS.test(title)));
/** "Network Tech - Onsite", "Project Coordinator (In-Person)", "Call Center Agent - In Office". */
const TITLE_ONSITE = /\b100% on-?site\b|[-–—|(,\]]\s*(?:local )?on-?site(?: only)?(?=\s*(?:$|[()[\]|,–—:-]))|[-–—|(,\]]\s*in[- ](?:office|person)\)?\s*$|\b[^\s-]+ in[- ]person\s*$/i;
const N = '(\\d|one|two|three|four|five)';
const IN_OFFICE = "\\bin[- ](?:the |our |an? )?(?:[A-Z][\\w.]* ){0,3}office\\b";
/** "3 days per week in the office", "in our Dallas office 2-3 days a week". */
const OFFICE_DAYS = [
  new RegExp(`\\b${N}(?:\\s*(?:-|–|to|or)\\s*${N})?\\s*(?:\\+\\s*)?days?\\s*(?:(?:a|per|each|every|/)\\s*week|weekly),?\\s*${IN_OFFICE}`),
  new RegExp(`${IN_OFFICE}\\s*(?:for |at least |a minimum of |approximately )?${N}(?:\\s*(?:-|–|to|or)\\s*${N})?\\s*(?:\\+\\s*)?days?\\s*(?:(?:a|per|each|every|/)\\s*week|weekly)`),
];
const ALL_WEEK = /\b(?:5|five)\b/;
const SAYS_ONSITE = /\bthis (?:is an? |position is |role is |job is )(?:fully |100% |full-time,? |strictly )*(?:on-?site|in[- ](?:person|office))(?![^.\n]{0,40}\bor (?:\w+ )?remote\b)(?: (?:position|role|job|opportunity|assignment|internship)\b|\s*[,.(]| (?:in|at|monday)\b)/i;
/** "LOCATION On-site in New York", "Work Model: In-office", "This role requires an active clearance and on-site work in Huntsville". */
const PLACE_ONSITE = /(?:^|\n|[.•*] )\W*(?:(?:job|work) )?(?:location|workplace(?: type)?|work (?:model|type|arrangement|setting|location|environment))\s*:?\s*(?:fully |100% )?(?:on-?site|in[- ]office)\b(?![^\n]{0,60}\b(?:remote|hybrid|or|days?|\dx)\b)|\brequires [^.\n]{0,60}\bon-?site work in [A-Z]/im;
/** The same said by a posting its board calls on-site: some days at home, every week. */
const SAYS_HYBRID = /\b(?:work )?(?:schedule|model|arrangement|setting|location type|location|workplace(?: type)?|work type)\s*:\s*hybrid\b(?! (?:or|\/) (?:on-?site|remote))|\bdesignated work[- ]from[- ]home day\b|\bwork(?:ing)?[- ]from[- ]home\s*(?::|on|every)\s*(?:mon|tues|wednes|thurs|fri)days?\b(?! (?:after|once))|\b(?:mon|tues|wednes|thurs|fri)days?,? (?:(?:being|is|are|as) )?(?:an? )?(?:optional )?(?:work(?:ing)?[- ]from[- ]home|wfh|remote)(?: days?)?\b/i;
const SAYS_REMOTE = /\b(?:fully|100%|completely) remote\b|\bremote (?:position|role|opportunity|job|work)\b|\bwork(?:ing)?[- ]from[- ]home\b(?! days?\b)|\bwork(?:ing)? remotely\b/i;
/** Remote work named to say this isn't it: "You want a fully remote internship" under "Not a fit if". */
const REMOTE_ELSEWHERE = /\byou (?:want|prefer|need|require|expect|are looking for|are seeking)\b[^.\n]{0,20}\bremote\b[^.\n]*/gi;

/** "Fully on-site, no remote option available", "remote work is not an option for this position", "This is an onsite role based in our Boston office": plainer than a word about remote work elsewhere in the posting. */
const NO_REMOTE = /\bremote(?: (?:positions?|eligible|jobs?|work))?\s?[:?]\s?no\b(?=\s*(?:\n|$|[.,;|)]))|\bremote work is not (?:an option|available|offered|permitted|possible|allowed)\b(?! (?:beyond|outside|abroad|from outside))|\bthis (?:is an? |is |role is |position is |job is )(?:fully|100%) on-?site\b(?![^.\n]{0,60}\b(?:remote|hybrid)\b)|\bthis is an? on-?site (?:role|position|job) (?:based|located) (?:in|at|out of)\b(?![^.\n]{0,60}\b(?:remote|hybrid)\b)|\bthis (?:role|position|job) is on-?site in [A-Z][^.\n]{0,30} on a full[- ]time basis\b|\b(?:fully|100%|strictly) on-?site,? (?:with )?no remote\b|\bno remote (?:work |working )?(?:option|work|arrangement)s?\b(?! (?:beyond|outside|abroad))|\b(?:job|role|position) is fully on-?site (?:in|at)\b|\bthis (?:(?:job|role|position|opportunity) )?(?:is not|isn['’]t) (?:an? )?(?:(?:hybrid|virtual) ?(?:or |\/))?(?:remote|work[- ]from[- ]home)(?: (?:job|role|position|opportunity))?\b(?![- ]?(?:only|first))|\b(?:this|it|and|location) is not a (?:work )?(?:remote|work[- ]from[- ]home)(?:(?: or |\/)(?:remote|work[- ]from[- ]home|hybrid))? (?:job|role|position|opportunity)\b|\bthis (?:role|position|job) will not be a remote\b|\bremote work (?:is )?not considered\b/i;
const NOT_ALL_REMOTE = /\bthis (?:is|job is|role is|position is) (?:hybrid and is )?not (?:a |eligible for )?(?:fully|100%|completely|entirely) remote\b/i;
/**
 * The employer's rule for its people, or a note at the top, on a job whose board names no way of working: "Location-based hybrid
 * policy: Currently, we expect all staff to be in one of our offices at least 25% of the time", "(Hybrid)", "Hybrid in Palo Alto, California".
 */
const HYBRID_HERE =
  /\blocation-based hybrid policy: |\bwe (?:operate|work) as a hybrid (?:workplace|company|team)\b|\bNICE-FLEX hybrid model\b|\bbased in [^.\n]{2,60} for our hybrid (?:working )?model\b|\bour roles are hybrid\b|^\s*\(hybrid\)|^\W*(?:location\W+)?hybrid in \p{Lu}|^\W*job type\s*[:–-]\s*hybrid\b|(?:^|[.!] )hybrid\.(?=\s|$)|\bwork schedule is (?:currently )?hybrid\b|\bthis is a (?:(?:full|part)-time,? |flexible )*\(?hybrid\)? (?:opportunity|position|role|job) (?:based in|but must)/imu;
/** "This is a hybrid role", not "a hybrid role at the intersection of sales and product"; "we currently require three days per week in the office", "On-site 3 days per week". */
const THIS_HYBRID = /\bthis (?:is |position is |role is |job is |role will be |position will be )(?:an? )?(?:[A-Z][\w.]+(?: [A-Z][\w.]+)?,?[- ]based,? )?(?:(?:full|part)[- ]time,? |fully |considered an? )*hybrid(?:[ -](?:role|position|job|schedule|opportunity|arrangement|work arrangement)\b(?!:|,? (?:remote|at the intersection|that (?:sits|blends|combines)|for someone|supporting|with minimal|\/|or remote))|(?=[.*]|,? (?:based|in|out|with|requir\w+|and (?:based|has)|balancing|working)\b))(?!\s*(?:\/|or)\s*(?:\w+ )?remote)|\bhybrid schedule (?:of|with|requiring) |^\W*hybrid:? [1-4][- ]days? (?:on-?site|in[- ](?:office|person))\b/i;
const DAYS_ASKED = new RegExp(
  `\\b(?:requir(?:e|es|ed|ing)|requirement|must|expected|work model|minimum of)\\b[^.\\n]{0,40}?\\b${N}(?:\\s*(?:-|–|to|or)\\s*${N})?\\s*days?\\s*(?:(?:a|per|each|every|/)\\s*week|weekly),?\\s*(?:${IN_OFFICE}|(?:in|at)[- ]?(?:the |our )?office\\b|on-?site\\b)` +
    `|\\bon-?site ${N}(?:\\s*(?:-|–|to|or)\\s*${N})?\\s*days? (?:a|per) week\\b|\\b${N} days? (?:a|per) week in[- ]office requirement` +
    // "with an on-site requirement of at least three days per week", "On-site 4x a week", "You'll be in our Seattle office 3 days a week".
    `|\\b(?:on-?site|in[- ](?:office|person)) (?:requirement|expectation|presence|schedule) (?:of|is) (?:at least |a minimum of |approximately )?${N}(?:\\s*(?:-|–|to|or)\\s*${N})?\\s*days?\\b` +
    `|\\bon-?site ${N}x (?:a|per) week\\b` +
    `|\\byou(?:['’]ll| will) (?:be|work) (?:on-?site|in[- ]person|${IN_OFFICE.slice(2)})(?: (?:at|in) [^.\\n]{0,40}?)? (?:for |at least |a minimum of )?${N}(?:\\s*(?:-|–|to|or)\\s*${N})?\\s*days? (?:a|per|each|every) week\\b`,
  'i',
);
/**
 * "This role is hybrid, three days a week in person in our Cambridge office", "Must be able to work from the office 3+ days a
 * week": said of this job or to the reader, in any order. "We use a hybrid model" is said of the company, and not of its remote jobs.
 */
const OFFICE_WEEK = new RegExp(`\\b${N}(?:\\s*(?:-|–|to|or)\\s*${N})?\\+?[\\s-]*(?:days?(?: (?:on-?site|in[- ](?:office|person)))?|x)\\s*(?:a|per|each|every|/)\\s*week\\b`, 'i');
const AT_WORK = /\b(?:office|on-?site|in[- ]person)\b/i;
const OF_THIS_JOB = /\bthis (?:is an? \w+ )?(?:role|position|job)\b|\b(?:role|position) (?:requires|is based)\b|\bmust (?:be|work|live|come|commute)\b|\byou(?:['’]ll| will|['’]re| must| are)\b|\bhybrid role\b|^\W*(?:job )?location\s*:|\bwill be on-?site\b|^\W*(?:[\p{L} ,.]{2,30}[—–-]\s)?(?:full[- ]time )?hybrid\b|^\W*in[- ]office \(|\bability to (?:commute to and )?work (?:on-?site|in[- ]person)\b/iu;
const NOT_THE_OFFICE = /\b(?:primarily|mostly) remote\b|\b(?:clients?|customers?|lunch\w*|snacks|perks?|training|trainings|travel(?:ing)? (?:to|up to|\d)|up to|in the field|employees|if|or remote|remote or)\b/i;
const NO_REMOTE_HIRES = /\b(?:unable to|cannot|can['’]t|do not|don['’]t|not (?:able to|currently|considering)|no)\b[^.\n]{0,40}\bremote\b(?: \w+)?/gi;

/** Said of some people, some jobs or some weeks, not of this job. */
const ONLY_SOME = /\b(?:if|those|candidates?|employees who|anyone|local|locals|near|within(?! (?:an? )?(?:reasonable|commut\w+)\b)|miles|radius|outside|prioriti\w*|prefer\w*|ideal\w*\b(?! for)|optional|fewer|hybrid option|remote-based|for (?:folks|\w* ?\w* ?employees|team members|people|anyone)|may|might|or (?:\w+ )?remote|remote (?:or|option)|except|unless|first|onboarding|listed as|some(?! (?:regular|in-office|flexibility))|most|other roles|depending|encouraged|as you|typically)\b/i;
const OPEN_TO_REMOTE = /\b(?:fully|100%|completely|entirely) remote\b|\bremote[- ]first\b|\bwork from anywhere\b|\bopen to remote\b|\bremote (?:candidates|applicants|option|position|role)\b|\b(?:location|workplace|work model)\s*:\s*[^\n.]{0,30}\bremote\b|\bthis (?:is a |role is |position is )(?:\w+ )?remote\b/i;

/**
 * "This full-time, onsite position is ...", "Onsite role: must be able to work in person in the New York office", "considered for
 * an in-office role, based in Atlanta": said of this job, so a word about working remotely elsewhere in the text doesn't undo it.
 */
const HERE_ONSITE =
  /\bthis (?:is an? )?(?:(?!not\b|remote|hybrid|travel)[\w%-]+,? ){0,4}(?:on-?site|in[- ](?:person|office))(?:,? (?!and\b|or\b|remote|hybrid)[\w-]+)? (?:position|role|job|opportunity)\b|\bthis role is for in[- ]person \w+ at our\b|^\W*(?:on-?site|in[- ](?:person|office)) (?:position|role) ?(?::|at our\b)|\(\s*(?:on-?site position|(?:in[- ]person|on-?site) required)\s*\)|\bapplicants will be considered for an in[- ]office role\b/i;
const onsiteHere = (text: string): boolean =>
  /\b(?:on-?site|in[- ](?:person|office))\b/i.test(text) &&
  !/\b(?:fully|100%|completely|entirely) remote\b|\bremote[- ]first\b|\bthis (?:is a |role is |position is )(?:\w+ )?remote\b/i.test(text) &&
  text.split(/(?<=[.!?])\s+|\n+/).some((s) => HERE_ONSITE.test(s) && !/\b(?:remote|hybrid|travel\w*)\b/i.test(s) && !ONLY_SOME.test(s));

/**
 * "This role will be based in our San Francisco office", from an employer whose board calls the job remote: Brex did so with all
 * its 133. Not "can be based in our office or remotely", nor "a remote position, based out of our headquarters".
 */
const BASED_HERE =
  /^\W*(?:location\W+)?(?:this|the) (?:role|position|job) (?:is|will be) (?:an? (?:full[- ]time |permanent |salaried |exempt )*(?:position|role) )?(?:based|located) (?:in|at|out of) (?:our|the) [^.\n]{0,60}\b(?:offices?|headquarters|hq)\b|\b(?:role|position) (?:requires|is) (?:5|five) days (?:on-?site|in[- ]person|in[- ]office) (?:in|at) our\b|\brequires you to be in[- ]person (?:5|five) days a week in our\b|\bto work on-?site full[- ]time in our\b|\bposition requires the employee to be on-?site full[- ]time\b|\bwill be on-?site in the [^.\n]{2,40} office (?:5|five) days (?:a|per) week\b|\bability to work on-?site at our [^.\n]{2,50} office monday through friday is required\b/i;
/** "Up to four weeks per year of fully remote work", "work remotely on Mondays": a perk of a job with an office. */
const REMOTE_PERK = /\bwe are a remote[- ]first company, but\b|\b(?:weeks?|days?|months?)\b[^.\n]{0,40}\b(?:fully )?remote\b[^.!\n]*|\bremotely on (?:mon|tues|wednes|thurs|fri)days?\b/gi;
const ANY_DAYS_HOME = /\bhybrid\b|\bdays? [^.\n]{0,30}\bper week\b|\bdays? (?:a|each) week\b|\bremote(?:ly)? (?:on )?(?:mon|tues|wednes|thurs|fri)days?\b|\bfrom home\b/i;
function officeHere(whole: string): Workplace | null {
  if (!/\b(?:based|located|on-?site|in[- ]person)\b/i.test(whole)) return null;
  const text = whole.replace(REMOTE_PERK, ' ');
  const here = text.split(/(?<=[.!?])\s+|\n+/).find((s) => BASED_HERE.test(s) && !/\bremote|\banywhere\b/i.test(s) && !ONLY_SOME.test(s));
  if (!here || /\bopen to remote\b|\bremote(?:ly located| based|-based)? (?:candidates|applicants|option)\b|\bthis (?:is a |role is |position is )(?:\w+ )?remote\b/i.test(text)) return null;
  return !/\b(?:5|five) days\b|\bfull[- ]time in our\b|\bemployee to be on-?site\b|\bmonday through friday\b/i.test(here) && ANY_DAYS_HOME.test(whole) ? 'hybrid' : 'onsite';
}

/** Days in the office asked of everyone in a job its board calls remote: hybrid, or on-site for all five. */
function daysAsked(whole: string): Workplace | null {
  const text = whole.replace(NO_REMOTE_HIRES, ' ');
  if (!/\bhybrid\b|\b(?:days?|\dx)\b[^.\n]{0,20}\bweek/i.test(text) || OPEN_TO_REMOTE.test(text)) return null;
  let before = '';
  for (const s of text.split(/(?<=[.!?])\s+|\n+/)) {
    const days = DAYS_ASKED.exec(s)?.[0] ?? (OF_THIS_JOB.test(s) && AT_WORK.test(s) && !NOT_THE_OFFICE.test(s) ? OFFICE_WEEK.exec(s)?.[0] : undefined);
    // "If you live within 30 miles of 9451 E. Via de Ventura, you'll be required…" breaks at the "E."
    const some = ONLY_SOME.test(s) || /\b(?:if you (?:live|reside|are)|within \d+|radius)\b[^.!?]*(?: [A-Z]\.)?$/i.test(before);
    before = s;
    if ((days || THIS_HYBRID.test(s)) && !some) return days && ALL_WEEK.test(days) ? 'onsite' : 'hybrid';
  }
  return null;
}

/** "Location: Chicago, IL (Hybrid)", "Work arrangement: In-office Mon-Weds, remote Thurs-Fri": the line that says where. */
const WHERE_LINE = /^[^\p{L}\n]{0,6}(?:(?:job|work|office|position|primary|role) )?(?:(?:work )?location(?: type)?|(?:work(?:place)?|job|position) (?:model|type|arrangement|mode|setting|environment|location)|workplace|(?:work )?schedule)s?(?:\(s\))?\s*:\s*([^\n]{3,200})$/gimu;
/** Offered to some, later or as one of several ways. */
const NOT_SETTLED = /\(or hybrid|\b(?:not|non|no|eventually|optional|possib\w*|potential\w*|available|availability|eligible|after|once|future|subject to|to be determined|tbd|prefer\w*|preference|candidates?|some (?:roles|projects)|choice|flexib\w*|consider\w*|open to|or remote|remote or|remote|fully|or on-?site|on-?site or|or in[- ](?:office|person))\b|hybrid\s*\/|\/\s*hybrid/i;
/** "3 days in-person, with the option to work 1 of those days remotely", "1 week remote 1 week onsite", "50% remote / 50% onsite". */
const HALF_AND_HALF = /\b(?:mix(?:ture)? of (?:in[- ]office|on-?site|in[- ]person) and remote|(?:one|two|three|four|[1-4]) days? remote|remote (?:mon|tue|wed|thu|fri)\w*|(?:with|and) (?:the |an )?(?:option|ability|flexibility) to work (?:a few|(?:one|two|three|[1-4])(?: (?:to|or) (?:two|three)|[-–][2-4])?)(?: of those)? (?:days? )?(?:(?:a|per|each) week )?(?:remotely|from home)|(?:one|1) week (?:remote|from home)\W+(?:(?:and|then) )?(?:one|1) week (?:on-?site|in[- ](?:the )?office)|\d\d ?% remote\W+(?:and )?\d\d ?% (?:on-?site|in[- ](?:the )?(?:office|person)))\b|\bhybrid\b\W{1,3}(?:(?:with )?(?:the )?ability to work from home [1-4]|on-?site [1-4] days? (?:&|and|\/) remote [1-4] days?)\b/i;
/** "Onsite 4 days a week and 1 day remotely", "three days in the office and up to two days at home", "the option to work remotely one day a week". */
const DAYS_AT_HOME = new RegExp(
  [
    String.raw`\b(?:two|three|four|[2-4]) days?(?: ?(?:a|per|each|every|\/) ?week)?,? (?:(?:together|working|work) )?(?:(?:on[- ]?site|in[- ](?:the |our |an? )?(?:office|person))\b|(?:together )?in [A-Z]\w+(?=, ))[^.\n]{0,70}?(?:\b(?:and|with)\b|&|,|\/|;)\s?(?:up to )?(?:one|two|three|[1-3]) days?(?: ?(?:a|per|each|every) week)? (?:working |of )?(?:remote(?:ly)?|wfh|(?:from |at )home)\b`,
    String.raw`\b(?:flexibility|option|optional|ability|welcome)\W+(?:to )?(?:work|telework) (?:remotely |from home )(?:for )?(?:up to )?(?:one|two|three|[1-3]) days? ?(?:a|per|each|every|\/) ?week\b`,
    String.raw`\bon-?site (?:two|three|four|[2-4]) days? ?(?:a|per|each) week and (?:one|two|three|[1-3]) days? remotely\b|\b(?:in[- ]person|on-?site) (?:two|three|four|[2-4]) days a week and remote(?:ly)? (?:one|two|three|[1-3]) days?\b`,
  ].join('|'),
  'i',
);
/** The days at home come later, or only perhaps. */
const HOME_LATER = /\b(?:after|first \d+ days|following|once|eventually|may|might|potential\w*|possib\w*|future|months?|probation\w*|transition\w*|parents?|not eligible|if approved|with approval|case[- ]by[- ]case)\b/i;
const daysAtHome = (text: string): boolean =>
  /\b(?:remote(?:ly)?|home|wfh)\b/i.test(text) && text.split('\n').some((line) => {
    const m = line.length < 4000 ? DAYS_AT_HOME.exec(line) : null;
    if (!m) return false;
    const from = line.lastIndexOf('. ', m.index) + 1;
    const to = line.indexOf('. ', m.index + m[0].length);
    return !HOME_LATER.test(line.slice(from, to < 0 ? undefined : to + 60));
  });
/** "Hybrid / Remote", "Remote or hybrid, depending on your area": at least not on-site. */
const REMOTE_OR_HYBRID = /\b(?:hybrid\)?\s*(?:\/|or|\|)\s*\(?remote|remote\)?\s*(?:\/|or|\|)\s*\(?hybrid)\b/i;
/** "Hybrid (in-office and remote)", "Hybrid 3 days onsite/2 remote" say what hybrid is, and "Irving, TX / Hybrid" offers no other way. */
const WHAT_IT_IS = /\bhybrid\W{1,3}(?:some |[1-4] days? |days? )?(?:in[- ])?(?:the )?(?:office|on-?site|person)\s*(?:and|&|\+|\/)\s*(?:some |limited |[1-4] (?:days? )?)?(?:remote|(?:work )?from home)(?: work)?\b/gi;
/** "Phoenix, AZ (onsite at client site)": on-site, whoever's site it is. */
const AT_THE_CLIENT = /\bon-?site at (?:the |a )?(?:client|customer)(?:['’]s)? (?:site|location|office)s?\b/gi;
const TOWN_THEN_HYBRID = /(, [A-Z]{2}|^\W*(?!On-?[Ss]ite|Remote|Field|In[- ]|Office|Flex)\p{Lu}[\p{L} .–-]{2,40}\p{L})\s*\/\s*(?=[Hh]ybrid\b(?!\s*\/))/u;
const whereLines = (text: string): string[] => [...text.matchAll(WHERE_LINE)].map((m) => m[1]!.replace(AT_THE_CLIENT, 'onsite').replace(WHAT_IT_IS, 'Hybrid').replace(TOWN_THEN_HYBRID, '$1, '));
/** An office and building sites, or a day and a night shift: hybrid, but nothing from home. */
const OTHER_HYBRID = /\bhybrid environment of (?:the )?office and (?:in )?(?:the )?field\b|\bhybrid \d{1,2}:\d\d/i;
const lineSaysHybrid = (text: string): boolean =>
  /\b(?:hybrid|remote(?:ly)?)\b/i.test(text) && whereLines(text).some((line) => !OTHER_HYBRID.test(line) && ((REMOTE_OR_HYBRID.test(line) && !NOT_SETTLED.test(line.replace(REMOTE_OR_HYBRID, ' '))) || (/\bhybrid\b/i.test(line) && !NOT_SETTLED.test(line)) || (HALF_AND_HALF.test(line) && !/\beventually\b/i.test(line))));

/** "Chicago, IL (Hybrid)", "On-site, five days per week, in San Antonio, Texas" on a job its board calls remote. */
const LINE_FROM_HOME = /\b(?:remote\w*|home|anywhere|nationwide|virtual|telework|distributed|interview\w*|initial\w*|training|clients?|customers?|if|travel\w*)\b/i;
const LINE_ONSITE = /^\W*(?:fully |100% |strictly |full[- ]time )?(?:on-?site|in[- ](?:person|office))\b|[(,|–—-]\s*(?:fully |100% )?(?:on-?site|in[- ](?:person|office))\)?\s*$/i;
/** "Temple, TX, 100% onsite", "Austin, Texas, 5 days in-office required": no day is left for home, whatever else the text or the board says. */
const LINE_ALL_ONSITE = /\b(?:100 ?%|fully) (?:on-?site|in[- ](?:person|office))\b|\b(?:5|five) days?(?: (?:a|per) week|\/week)?,? (?:on-?site|in[- ](?:the )?(?:person|office))\b/i;
/** "Salt Lake City, Utah (on-site)", as the posting's one location. */
const TOWN_ONSITE = /^\W*\p{Lu}[^()\n]{2,60}\((?:fully |100% )?(?:on-?site|in[- ](?:person|office))[^()]{0,30}\)\W*$/iu;
const TOWN_HYBRID = /^\W*\p{Lu}[^\n]{2,60}(?:\(|[|,–—-]) ?hybrid(?: \d days?[^()\n]{0,30})?\)?\W*$|^\W*hybrid\s*[-–—,|]\s*\p{Lu}[^\n,]{2,30}, [A-Z]{2}\b[^\n]{0,20}$/iu;
const TOWN_SOME_DAYS = /^\W*\p{Lu}[^()\n]{2,60}\((?:on-?site|in[- ](?:the )?(?:office|person)),? (?:[1-4]|one|two|three|four) days?\b/iu;
const SOME_DAYS = /\b(?:[1-4]|one|two|three|four)\+? ?(?:days?|x)\b/i;
/** Whether the posting's own location line leaves nothing open. `every`: only a line that rules out days at home does. */
function lineSettles(text: string, every: boolean): boolean {
  const lines = whereLines(text).map((l) => l.replace(/\b(?:up to )?(?:\d+ ?% )?travel\b.*$|\btravel (?:up to|is)\b.*$/i, ''));
  if (!lines.length || lines.some((l) => LINE_FROM_HOME.test(l) || /\bhybrid\b/i.test(l) || SOME_DAYS.test(l) || NOT_SETTLED.test(l.replace(LINE_ALL_ONSITE, ' ')))) return false;
  return lines.some((l) => LINE_ALL_ONSITE.test(l) || (!every && TOWN_ONSITE.test(l)));
}
function lineSaysHere(text: string): Workplace | null {
  if (!/\b(?:hybrid|on-?site|in[- ](?:person|office))\b/i.test(text)) return null;
  const lines = whereLines(text);
  if (lines.some((l) => LINE_FROM_HOME.test(l))) return null;
  if (lines.some((l) => /\bhybrid\b/i.test(l) && !NOT_SETTLED.test(l))) return 'hybrid';
  return lines.some((l) => LINE_ONSITE.test(l) && !NOT_SETTLED.test(l)) ? 'onsite' : null;
}

/** "Location: United States (Remote)", "Remote - US", "Phoenix, AZ (Remote)" on a job its board says nothing of: the whole line, with no other way beside it. */
const COUNTRY = String.raw`(?:the )?(?:United States(?: of America)?|USA?|U\.S\.(?:A\.)?)`;
const LINE_REMOTE = new RegExp(String.raw`^\W*(?:work from home|(?:fully |100% )?remote(?:\W+(?:(?:in|within|from|across|anywhere in) )?${COUNTRY})?|${COUNTRY}\W+(?:fully |100% )?remote|(?:based in )?\p{Lu}[^\n,()|/]{2,30}(?:, [A-Z]{2})? ?\((?:fully |100% )?remote\))\W*$`, 'iu');
/** "Remote w/ extensive travel", "Remote - Must reside in the United States", "Primarily remote. Must be based in San Diego", "US-MI-REMOTE", "Austin, San Jose, New York (Remote)". */
const HOME_AND_TRAVEL = new RegExp(
  [
    String.raw`^\W*(?:(?:primarily|mostly|fully|100%) )?remote(?:-based)?(?:\W+| w\/ ?| with | and )(?:(?:extensive|frequent|some|occasional|regular|limited|light|up to \d+ ?%|\d+ ?%) )?travel\w*\b`,
    String.raw`^\W*(?:fully |100% )?remote\W+(?:candidates )?must (?:reside|live|be (?:based|located|a resident))\b`,
    String.raw`^\W*(?:primarily|mostly) remote\b(?!\W+(?:area|site|location|field)s?\b)`,
    String.raw`^\W*US[-_][A-Z]{2}[-_]REMOTE\W*$`,
    String.raw`^\W*remote\s*\/\s*work from home\W*$`,
    String.raw`^\W*\p{Lu}[^\n()|/]{2,70} ?\((?:fully |100% )?remote(?:[;,] (?:occasional |some )?travel[^()]*)?\)\W*$`,
  ].join('|'),
  'iu',
);
const lineSaysRemote = (text: string): boolean => {
  if (!/\bremote\b|\bwork from home\b/i.test(text)) return false;
  const lines = whereLines(text);
  return lines.some((l) => LINE_REMOTE.test(l) || HOME_AND_TRAVEL.test(l)) && !lines.some((l) => /\b(?:hybrid|on-?site|office|in[- ]person|not?)\b/i.test(l));
};
/** "Location: Onsite, Sunnyvale, California (5 days a week in the office)", from an employer whose board calls the job hybrid and whose text never does. */
const lineSaysOnsite = (text: string): boolean =>
  !/\b(?:hybrid|remote\w*|from home|tele-?work\w*)\b/i.test(text) && lineSaysHere(text) === 'onsite' && !whereLines(text).some((l) => /\b(?:[1-4]|one|two|three|four)\+? ?(?:days?|x)\b/i.test(l));

/** "This role is 5 days a week in office in San Francisco", "On-site, five days a week": every working day, on a job its board calls hybrid. */
const FIVE_DAYS =
  /\b(?:5|five)(?: full)?[ -]?(?:days?|x)\b[^.\n]{0,40}\b(?:in[- ]?(?:the |our )?(?:\w+ )?office|on-?site|in[- ]person)\b|\b(?:in[- ]?(?:the |our )?(?:\w+ )?office|on-?site|in[- ]person)\b[^.\n]{0,25}\b(?:5|five)(?: full)?[ -]days?\b/i;
/** The first weeks, some of the people or a range ("4-5 days"): not every week of this job. */
const NOT_EVERY_WEEK =
  /\b(?:[1-4]|one|two|three|four)\+?\s*(?:-|–|to|or)\s*(?:5|five)\b|\b(?:up to|at least \d|per month|a month|initial\w*|first|training|onboarding|until|season\w*|could|would|some|select|may|might|based on|flexib\w*|hybrid|home|remote|lunch\w*|meals?|snacks|aim|clinic|clients?|customers?|contractors?|interns?|option\w*|if|unless|except|prefer\w*|ideal\w*|typically)\b/i;
const allWeekHere = (text: string): boolean =>
  /\b(?:5|five)\b/i.test(text) && text.split(/(?<=[.!?])\s+|\n+/).some((s) => FIVE_DAYS.test(s) && !NOT_EVERY_WEEK.test(s.replace(/\b(?:no|not|isn['’]t|zero) (?:an? )?(?:remote|hybrid)\b/gi, ' ')));

/** "All work is on-site. This is not a hybrid or remote position", from an employer whose board calls the job hybrid. */
const NEITHER = /\b(?:this|it|(?:position|role|job)) (?:is not|isn['’]t) (?:eligible for |open to |an? )?(?:hybrid (?:or|nor|\/) (?:an? )?(?:fully )?remote|(?:fully )?remote (?:or|nor|\/) (?:an? )?hybrid)\b|\bnot a hybrid (?:position|role|job)\b|\bno (?:remote or hybrid|hybrid or remote) (?:work|option|schedule|arrangement)s?\b/i;
/**
 * "This is a remote position", "This role is fully remote": a whole sentence about this job, with nothing after it that takes it back.
 * Only against a board's "hybrid": GE Vernova ends 38 on-site postings with "This is a remote position", under "This is not a remote position".
 */
const HOME_JOB =
  /^\W*(?:please note:? )?(?:this|the) (?:is an? |(?:position|role|job|opportunity) is (?:an? )?)(?:(?:fully|100%|completely|entirely|full[- ]time|permanent|currently an?),? ){0,3}(?:remote|work[- ]from[- ]home)\b(?!\W{0,3}(?:first|area|site|location|sensing|support|monitoring|or|and|hybrid|to start|field)\b)(?![^.\n]*\b(?:or|until|then|when|territory|initial\w*|temporar\w*|hybrid|on-?site|in[- ](?:person|office)|office|except\w*|within commuting)\b)/i;
/** An office some days, or a wish for people near one: the posting's "remote" is only part of it. */
const OFFICE_TOO =
  /\bhybrid\b|\bproject-by-project\b|\bin person,? office\b|\bregular fieldwork\b|\b(?:days?|times?) (?:a|per|each) (?:week|month)\b[^.\n]{0,40}\b(?:office|on-?site|in[- ]person)\b|\b(?:office|on-?site|in[- ]person)\b[^.\n]{0,40}\b(?:days?|times?) (?:a|per|each) (?:week|month)\b|\b(?:role|position|job) is (?:based|located) (?:in|at)\b|\bin[- ]office (?:days?|requirement|expectation)|\bability to work (?:on-?site|in[- ]person)\b/i;
const saysHomeJob = (text: string): boolean => text.split(/(?<=[.!?])\s+|\n+/).some((s) => HOME_JOB.test(s));
const homeJob = (text: string): boolean =>
  /\b(?:remote|from[- ]home)\b/i.test(text) && !OFFICE_TOO.test(text) && !SAYS_ONSITE.test(text) && !says(NO_REMOTE, text) && !onsiteHere(text) &&
  (saysHomeJob(text) || lineSaysRemote(text));
/**
 * One sentence that calls this very job hybrid, on a job its board calls on-site or says nothing about: "This position will be
 * hybrid in Plano, TX", "Superhuman offers a dynamic hybrid working model for this role", "Hybrid (3 days per week onsite)",
 * "San Francisco, CA (Hybrid)", "a flexible hybrid model of 3 days onsite and 2 days remote".
 */
const DAYS_SPLIT = String.raw`(?:(?:at least |a minimum of |minimum of |minimum |requiring |approximately |roughly |about )?(?:[1-4]|one|two|three|four)(?:\+|x)?(?:\s*(?:-|–|to|or)\s*(?:[2-4]|two|three|four))?[ -]*(?:days?|x)?(?: (?:\w+ ){0,2}?)?(?:(?:a|per|each|every|\/) ?week)?,? ?(?:in[- ]|on[- ]?|at |working |work )?(?:the |our )?(?:office|site|person)\b|\(?(?:[1-4] ?(?:-|–|to|or) ?)?(?:[2-4]|two|three|four) days?(?: (?:a|per) |\s*\/\s*)week\b)`;
const JOB_IS_HYBRID = new RegExp(
  [
    String.raw`\bthis (?:position|role|job|internship|opportunity) (?:will be|is(?: on)?|is considered|will be considered|(?:is|has been) (?:currently )?designated as|is designated as flexible \(aka|(?:will )?(?:follows?|operates?|works?)(?: (?:as|on|in|under))?|(?:offers|has|will have|will offer|provides)) (?:an? )?(?:(?:flexible|dynamic|currently|primarily) ?[,/]? ?)*hybrid\b(?!,? (?:of\b|between|operator|role (?:that|combining|spanning)|at the intersection))`,
    String.raw`\b(?:expect|designated) this (?:role|position|job) (?:to be|as) (?:an? )?hybrid\b`,
    String.raw`\boffers? an? (?:(?:flexible|dynamic),? )?hybrid (?:\w+ )?(?:model|schedule|arrangement) for this (?:role|position)\b`,
    String.raw`\bthe (?:role|position) (?:offers|follows|has) an? (?:flexible )?hybrid(?:\/flexible)? (?:\w+ )?(?:model|schedule|arrangement)\b`,
    String.raw`\b(?:is|will be) (?:primarily )?(?:based|located) (?:in|at|out of) [^.\n]{2,70}?\b(?:(?:with|on) (?:an? |some )?(?:\d+% )?hybrid (?:flexibility|basis|model|schedule|working style|telework schedule)|and follows a hybrid schedule)\b`,
    String.raw`\bhybrid(?: (?:office|work(?:ing|place)?|schedule|model|basis|role|position|mode of work|arrangement|setup|in-office (?:presence|attendance)))*\)?(?: that translates to|,? (?:with|of|requiring)(?: in-office work required)?|[:,;(–—-])*\s*\(?` + DAYS_SPLIT,
    String.raw`\bhybrid \(\d\+\d\) schedule\b`,
    String.raw`\bhybrid approach,? (?:with teams in the office|including required in-office days)\b`,
    String.raw`\b(?:based in our [^.\n]{2,40} office|(?:full|part)[- ]time(?:\/exempt)?|\d{1,2} ?[ap]\.?m\.?),? ?[-–—|(]? ?hybrid\)?\W*$`,
    // The line that names the way of working: "Hybrid", "Workplace Designation: Hybrid", "Onsite/Hybrid: Hybrid".
    String.raw`^\W*(?:(?:work(?:ing|place)?|job|position|office|remote|hybrid|on-?site|type|schedule|setting|setup|set-up|arrangement|format|model|mode|designation|status)[ \/]*)*(?::\s*|^\W*)hybrid\W*$`,
    String.raw`^\W*hybrid(?: working)?\s*(?::|[-–—])\s*(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri)(?:day)?s?\W+(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri)(?:day)?s? )?in[- ](?:the )?office|this role is required to be in|one to two days)\b`,
    String.raw`\bhybrid of (?:at-home|remote) and (?:in-office|on-?site) work\b`,
    String.raw`\bco-located (?:and )?hybrid\b|\bworking schedule is hybrid\b`,
    String.raw`\bhybrid (?:\w+ )?model\b[^.\n]{0,40}\b(?:half|[3-7]\d ?%) of (?:your|the|their) time\b`,
    String.raw`\bthis will be an? hybrid (?:on-?site )?(?:internship|position|role)\b(?! that)`,
    String.raw`\bhybrid (?:schedule )?\(?(?:in[- ]?office|on-?site) ?(?:\/|and|&) ?(?:remote|(?:work )?from home)\)?`,
    String.raw`\bremote\/hybrid\/on-?site\s*:\s*hybrid\b`,
    String.raw`^\W*hybrid model\W+telemedicine and in-person flexibility\b`,
    String.raw`, [A-Z]{2}(?: area)?,? ?[(|–—-]\s*hybrid\)?\W*$`,
  ].join('|'),
  'i',
);
/** Offered to some, later, as one of several ways, or refused. */
const NOT_THIS_JOB = /\b(?:if|may|might|could|can|some(?! time)|many|most|certain|select|not|no|never|unable|options?|eligible|depending|depends|varies|after|once|future|eventually|remote,? (?:or |and )?hybrid|hybrid(?:,| or| and|\/) ?(?:\w+ )?remote|or remote|remote or|or (?:fully )?(?:on-?site|in[- ](?:office|person))|on-?site or|prefer\w*|candidates (?:near|local)|within \d+ miles|roles posted|courses?|classes|students?|teaching|cloud|vehicles?|events?|hybrid (?:compensation|pay|bonus)|teams with|managing)\b|\bexperience (?:with|in|managing|leading|working)\b/i;
const jobIsHybrid = (text: string): boolean => /\bhybrid\b/i.test(text) && text.split(/(?<=[.!?])\s+|\n+/).some((s) => /\bhybrid\b/i.test(s) && JOB_IS_HYBRID.test(s) && !NOT_THIS_JOB.test(s.replace(/\bremote\/hybrid\/on-?site\s*:/i, ' ')));
/** "This position is fully in-office", "This role is 100% in person", in a posting that never says hybrid though its board does. */
const ALL_HERE = /\b(?:role|position|job) is (?:based in [^.\n]{3,40} and is )?(?:an? |designated as an? |based )?(?:fully|100%) (?:on-?site|in[- ](?:person|office))\b(?![^.\n]{0,60}\b(?:remote|or)\b)|\bthis is an? (?:fully|100%) (?:on-?site|in[- ](?:person|office)) (?:position|role|job)\b/i;
/**
 * What a title or a plain sentence settles about where the work is done, over what the board's fields suggested:
 * "(Hybrid)" in the title, "3 days per week in our office", or "This is a 100% onsite role" under a remote location.
 */
/** The title as the posting itself repeats it at its top: "Licensed Clinician – Hybrid, Mostly Telehealth (Ontario Area)". */
function titleAtTop(title: string, text: string): string {
  const letters = (s: string) => s.toLowerCase().replace(/[^a-z\d]+/g, '');
  const head = (s: string) => letters(s.split(/[-–—|(,/·]/)[0]!).slice(0, 40);
  const [whole, start] = [letters(title), head(title)];
  if (start.length < 8) return '';
  return text.split('\n', 6).find((l) => l.length < 160 && !/[.!?]\s*$/.test(l) && (letters(l).startsWith(start) || (head(l).length >= 12 && whole.startsWith(head(l))))) ?? '';
}

export function settleWorkplace(title: string, text: string, workplace: Workplace): Workplace {
  if (/^\s*on-?site\s*[-–—:|]\s|\(\s*(?:100% |fully )?on-?site(?:\)|\s*[-–—:|]\s)/i.test(title)) return 'onsite';
  if (TITLE_ONSITE.test(title) && !/remote|hybrid|wfh|from home|\bdays?\b.*\boffice\b/i.test(title)) return 'onsite';
  // "(Remote/Hybrid)" offers both: what the board says stands.
  if (titleHybrid(title)) return /\bremote\b/i.test(title) ? workplace : 'hybrid';
  if (TITLE_PARTLY.test(title)) return 'hybrid';
  const top = workplace === 'hybrid' || /remote|hybrid|on[- ]?site/i.test(title) ? '' : titleAtTop(title, text);
  if (top && !/\bon-?site\b|\bin[- ](?:office|person)\b/i.test(text.slice(0, 400))) {
    if (titleHybrid(top)) return /\bremote\b/i.test(top) ? workplace : 'hybrid';
    if (titleRemote(top)) return 'remote';
  }
  // The board's field says hybrid, the title says remote, and the text never speaks of an office some days.
  if (workplace === 'hybrid' && titleRemote(title) && !/\bhybrid\b|\bon-?site\b|\bin[- ](?:the |our )?office\b/i.test(text)) return 'remote';
  if (workplace === 'hybrid' && (allWeekHere(text) || lineSettles(text, true))) return 'onsite';
  // A board's "hybrid" on a truck driver or a cashier: nothing in the posting says any of it is done from home.
  if (workplace === 'hybrid' && (isHandsOn(title, text) || (ON_THE_SPOT.test(title) && !NOT_HANDS_ON.test(title))) && !SOME_FROM_HOME.test(text)) return 'onsite';
  if (workplace === 'hybrid' && (NEITHER.test(text) || lineSaysOnsite(text) || (ALL_HERE.test(text) && !/\bhybrid\b/i.test(text)))) return 'onsite';
  if (workplace === 'hybrid' && !isHandsOn(title, text) && !ON_THE_SPOT.test(title) && !/\bhybrid\b|\bon-?site\b|\bfield\b/i.test(title) && homeJob(text)) return 'remote';
  if (workplace === 'onsite') {
    if (titleRemote(title)) return 'remote';
    const days = OFFICE_DAYS.map((re) => re.exec(text)?.[0]).find((d) => d && !ALL_WEEK.test(d));
    return days || says(SAYS_HYBRID, text) || (!isHandsOn(title, text) && !ON_THE_SPOT.test(title) && says(HYBRID_HERE, text)) || (!isHandsOn(title, text) && (lineSaysHybrid(text) || (!ON_THE_SPOT.test(title) && (jobIsHybrid(text) || daysAtHome(text))))) ? 'hybrid' : !isHandsOn(title, text) && !says(NO_REMOTE, text) && !SAYS_ONSITE.test(text) && !onsiteHere(text) && lineSaysRemote(text) ? 'remote' : 'onsite';
  }
  if (workplace === 'remote' && !/\bremote\b/i.test(title)) {
    if (AT_SEA.test(title) || AT_SEA.test(text) || goesToHomes(title, text)) return 'onsite';
    const said = text.replace(REMOTE_ELSEWHERE, ' ');
    if (lineSettles(said, false)) return 'onsite';
    // "San Francisco, CA (in office 3 days a week)", though the company calls itself remote-first further down.
    const lines = whereLines(said);
    if (!lines.some((l) => LINE_FROM_HOME.test(l)) && lines.some((l) => TOWN_SOME_DAYS.test(l) && !NOT_SETTLED.test(l))) return 'hybrid';
    // "Location: Charlotte Metro Area (Fort Mill, SC) | Hybrid", though a line for all jobs speaks of remote work.
    if (lines.length && lines.every((l) => TOWN_HYBRID.test(l) || !/\b(?:hybrid|remote|on-?site|home|virtual|anywhere|nationwide)\b/i.test(l)) && lines.some((l) => TOWN_HYBRID.test(l) && !NOT_SETTLED.test(l)) && !saysHomeJob(said)) return 'hybrid';
    if (says(NO_REMOTE, said) || onsiteHere(said) || ((SAYS_ONSITE.test(said) || PLACE_ONSITE.test(said) || /^\s*on-?site\b/i.test(title)) && !SAYS_REMOTE.test(said))) return 'onsite';
    return officeHere(said) ?? daysAsked(said) ?? (NOT_ALL_REMOTE.test(said) ? 'hybrid' : OPEN_TO_REMOTE.test(said) || SAYS_REMOTE.test(said) ? workplace : (lineSaysHere(said) ?? workplace));
  }
  return workplace;
}

/** "Location: Shipboard", "Cruise Ship Art Coordinator": home is where the crew is not. */
const AT_SEA = /\blocation:\s*(?:shipboard|on ?board)\b|^cruise ship\b/i;

/** "This is a travel role that requires on-site visits to participants homes", a therapist's helper "providing in-home services": at the patient's home, not the worker's own. */
const CARES_IN_PERSON = /\b(?:nurse|rn|lpn|therapist|therapy assistant|phlebotomist|caregiver|aide|rbt|bt|behaviou?r (?:technician|therapist))s?\b/i;
const AT_THEIR_HOME = /\b(?:on-?site visits? to|travel(?:ing)? to|drive to|visit(?:ing)?|equipment in|in) (?:our |the |a )?(?:patients?|clients?|participants?|members?)['’]?s?['’]? homes?\b|\bproviding in-home (?:\w+ )?services\b|\bindividualized in-home therapy\b/i;
const goesToHomes = (title: string, text: string): boolean => CARES_IN_PERSON.test(title) && !/\b(?:tele\w*|virtual\w*|triage)\b/i.test(title) && AT_THEIR_HOME.test(text) && !/\b(?:telehealth|telemedicine|virtual(?:ly)?|100% remote|fully remote)\b/i.test(text);

/** Work done with the hands, where the customer, the building or the truck is. */
const HANDS_ON =
  /\b(?:field service (?:technician|engineer|tech)|service technician|field technician|(?:hvac|solar|generator|fire alarm|pest control|tractor|trailer|diesel|voltage|electrical|maintenance|mobile|cable|fiber|roof\w*|appliance|repair|machine|equipment)\b[^,|]{0,30}\b(?:technician|mechanic|installer)|(?:truck|delivery|cdl|van|bus|box truck|route|local|class a|swing,?|over the road|otr|wholesale milk|shuttle|dump truck) driver|driver[-/ ]warehouse|driver\W{1,3}transporter|painter|cleaner|janitor|custodian|housekeeper|carpenter|electrician|plumber|pipefitter|welder|millwright|mason|roofer|drywaller|installer|laborer|landscaper|mechanic|bartender|barista|dishwasher|line cook|caregiver|home health aide|direct support professional|behavior technician|merchandiser|phlebotomist|forklift operator|superintendent|foreman|foreperson|arborist|tree climber|climber|ground ?(?:s?person|sman|man|worker)|grounds maintenance worker|tugboat (?:relief )?captain|deckhand|(?:equipment|crane|excavator|bulldozer|heavy equipment) operator|utility locator|process server|(?:cdl|heavy haul|class [ab])\b[^,|]{0,30}\bdriver|driver\b[^,|]{0,6}\bclass [ab]|certified nurs(?:ing|e) assistant|cna|pallet builder|warehouse associate|material handler|personal trainer|group fitness \w+|chief cook|event staff|physical therapists? skilled home health|(?:field|apprentice|fire\w*|equipment|property|vehicle|building|home) +inspector|field surveyor|field (?:property )?(?:claims )?adjuster|bucket operator|handyman|real estate photographer|home infusion (?:rn|nurse|registered nurse)|field services technician|field engineering technician|calibration technician|protection and control technician|voice (?:&|and) data technician|physical security technician|special security technician|warehouse (?:&|and) logistics associate)s?\b|\bdriver ?\/ ?operators?\b/i;
/** A title that names such work to coach, sell to, hire or manage the people who do it. */
const NOT_HANDS_ON = /\b(?:coach|recruiter|recruiting|manager|director|growth|sales|coordinator|scheduler|dispatch\w*|trainer|instructor|support (?:specialist|associate|representative)|engineer(?! (?:i|ii|iii)\b)|analyst|consultant|outreach|administrator|remote|virtual|tele\w*|online|from home|wfh)\b/i;
const TEXT_SAYS_REMOTE = /\b(?:fully|100%|completely) remote\b|(?<!\bnot an? )\bremote(?:ly)? (?:position|role|opportunity|job|work\w*)\b|\b(?:position|role|job) is (?:\w+ )?remote\b|\bwork(?:ing)?[- ]from[- ]home\b|\bwork(?:ing)? remotely\b/i;
/** "Fully remote position with 100% travel expected", "a remote position servicing the Northeast": no office, but the work is at the customers'. And words about the company's other jobs. */
const OUT_OF_A_TRUCK = /[^.\n]*(?:\bremote(?:ly)?\b[^\n]{0,90}\b(?:travel\w*|servicing|territory)\b|\btravel\w*\b[^.\n]{0,40}\bremote\b|\bstipend\b[^\n]{0,90}\b(?:remote|from home)\b|\b(?:majority|most|many) of our (?:roles|jobs|positions)\b[^.\n]*\bremote\b|\bnor is it a[^.\n]{0,20}\bfrom[- ]home\b)[^.\n]*/gi;
/** Said of the care itself in a caregiver's posting, but of the health plan in a mechanic's ("free virtual visits", "telehealth helpline"). */
const BY_VIDEO = /\btelehealth\b|\bvirtual\b/i;
const GIVES_CARE = /\b(?:caregiver|aide|support professional|behavior|nurs\w+|rn|cna|trainer|fitness|therapists?|phlebotomist)\b/i;
const REMOTE_PLACE = /\bremote\b/i;
/** Jobs done where the customers, patients or machines are, which some boards call hybrid. */
const ON_THE_SPOT = /\b(?:cashier|cook|line server|medical assistant|dental assistant|surgical technologist|sterile processing technician|machinist|machine operator|assembler|stocker|crew member|security guard|lifeguard|patient care technician|cleaning tech(?:nician)?|drivers?(?! (?:development|software|engineer\w*|metrics|performance|hiring|support|platform)))\b/i;
/** "This hybrid role is 40% driving and 60% warehouse work", "a hybrid pay": of such jobs, hybrid mostly means two kinds of work. */
const SOME_FROM_HOME = /\bhybrid\b(?!,? (?:role|position|responsible|pay|shift)\b)|(?<!\bnot a )\bremote(?:ly)?\b|\bfrom home\b|\btelework\w*|\bvirtual(?:ly)?\b/i;

/**
 * Work at the customer's machine, on a tower or behind a wheel. Their postings do say "a fully remote position": they mean no
 * office to report to, and "Remote" is where people look for work they can do from home.
 */
const OUT_THERE =
  /\b(?:field (?:services? |engineering |installation )?(?:technician|tech)|(?:wind(?: hub)?|wind turbine|tower|cabling|rail ?car|generator|diesel|deployment|installation|commissioning|construction materials?)(?: \w+)? (?:technician|installer)|radar installer|(?:route|relief|otr|cdl(?:[- ]a)?|truck|delivery|tanker)(?: \w+)? driver|cna|c\.n\.a\.|hha|chief cook|line cook|surveillance investigator|(?<!robotic )welder|showroom (?:associate|host|stylist|(?:shift )?lead))s?\b/i;
const FROM_A_DESK = /\b(?:software|it|desktop|network|help|desk|cloud|data|support|auditor|certification|instructor|virtual|remote|tele\w*|triage|cod(?:er|ing)|review\w*)\b/i;
export const outThere = (title: string): boolean => OUT_THERE.test(title) && !NOT_HANDS_ON.test(title) && !FROM_A_DESK.test(title);

export function isHandsOn(title: string, text: string): boolean {
  if (outThere(title)) return true;
  if (!HANDS_ON.test(title) || (NOT_HANDS_ON.test(title) && !/\bfield service engineer\b/i.test(title))) return false;
  const plain = text.replace(/\u00a0/g, ' ').replace(NOT_THAT, ' ');
  const said = mayMatch(plain, OUT_OF_A_TRUCK) ? plain.replace(OUT_OF_A_TRUCK, ' ') : plain;
  return !TEXT_SAYS_REMOTE.test(said) && !(GIVES_CARE.test(title) && BY_VIDEO.test(said));
}

/** Work tied to a school, a patient, a plant or a building, though its title says nothing of tools. */
const PLACE_BOUND =
  /\b(?:(?:elementary|middle|high)[- ]school\b[^,|]{0,20}\bteacher|(?:pre-?k|preschool|kindergarten|classroom|infant|toddler) (?:lead |assistant )?teacher|home health\w*|in[- ]home|(?:physical|occupational) therap(?:ist|y)(?: assistant)?|speech[- ]language pathologist|registered nurse|licensed (?:practical|vocational) nurse|lpn|lvn|cna|hha|patient care (?:associate|technician)|medical assistant|(?:in-)?plant manager|(?:restaurant|store|site|facilit(?:y|ies)) manager|facilit(?:y|ies) (?:engineer|maintenance \w+)|manufacturing engineer|safety coordinator|(?:roof|quality|home|building|construction|property) inspector|quality control manager|close protection|cdl|brand ambassador|videographer|ground operations|survey crew|primary care physician|family (?:medicine|practice) physician|pediatrician|(?:associate |general )?dentist|optometrist|phlebotomist|(?:underground |water well )?driller|(?:siding|gutters?|roofing|windows?|flooring|drywall|framing) (?:sub)?contractors?|subcontractors? - 1099|top helpers?|toolmaker|deckhand|tankerman|(?:first|second|third|1st|2nd|3rd|chief|piloting) mate|superintendant|first officers?|voter registration representative|photographers? (?:&|and) assistants?|hospice (?:\w+ )?social worker|sleep tech(?:nician|nologist)?|maintenance tech|(?:build|event tech) crew|veterinarian)\b|^(?:mate|team member)$/i;
/** "RN - Obstetrical Unit/Med/Surg", "Clinical Nursing Instructor": nursing at the bedside. */
const BEDSIDE = /^(?=.*\b(?:rn|nurses?|nursing|lpn)\b).*\b(?:critical care|progressive care|intensive care|icu|med[/ -]{0,3}surg\w*|obstetrical|operating room|emergency (?:room|department)|labor (?:and|&) delivery|clinical (?:nursing )?instructor)\b/i;
const NOT_BOUND = /\b(?:remote|virtual|tele\w*|online|wfh|triage|utilization|review\w*|cod(?:er|ing)|recruiter|consultant|consulting|software|supplier|case manager|informatics|educator|writer|quality control assistant)\b/i;
/** Any word at all of working from somewhere else. */
const FROM_AFAR = /\bremote|\bhybrid\b|\bfrom home\b|\bvirtual|\btele(?!vision|scop)|\bhome[- ]?(?:based|office)|\banywhere\b|\bwfh\b|(?<!\b(?:patients|members|customers|clients|people|families|practices|clinics|offices|stores|schools|locations|communities) )\bnationwide\b|\bdistributed (?:team|company|workforce)\b/i;
/** A text long enough to have said that a school nurse's job is done from home, and it doesn't. */
export const neverSaysRemote = (text: string): boolean => text.length >= 600 && !FROM_AFAR.test(text);
/** Whoever opens the office, orders its coffee and greets its visitors is in it, also at a company that calls itself remote. */
const RUNS_THE_OFFICE = /(?<!\b(?:business|management|project|program|proposal|front|back|medical|dental) )\b(?:office|workplace) (?:manager|admin(?:istrator)?)\b/i;
export const boundToPlace = (title: string, text: string): boolean => !NOT_BOUND.test(title) && (((PLACE_BOUND.test(title) || BEDSIDE.test(title)) && neverSaysRemote(text)) || (RUNS_THE_OFFICE.test(title) && !TEXT_SAYS_REMOTE.test(text)));

/** Ladders, attics, 50 pounds or more to lift: nobody does that from home. "Climbing the ladder" is a career. */
const BODY_WORK = /\bclimb\w*[^.\n]{0,40}\bladders\b|\bclimb (?:a|tall|extension) [^.\n]{0,20}\bladder\b|\b(?:attics?|crawl ?spaces?|rooftops)\b|\b(?:lift|carry)\w*[^.\n]{0,60}(?<![\d,.$])(?:[5-9]\d|1\d\d)\s?\+?\s?(?:lbs?|pounds)\b|\bjob ?sites?\b|\bcompany (?:vehicle|truck|van)\b/gi;
const BODY_TITLE = /\b(?:technician|tech|driver|electrician|apprentice|arborist|operator|installer|caregiver|cleaner|foreman|superintendent|inspector|mechanic|journeyman|crew|nurse|laborer|warehouse|packer|repair\w*|cook|climber|welder|plumber|locator|construction|groundsman|lineman|transporter)s?\b/i;
const DESK_TITLE = /\b(?:software|data|sales|account|product|marketing|recruit\w*|talent|attorney|counsel|vp|vice president|director|systems? engineer|analyst|scientist|writer|designer|payroll|finance|remote|virtual|support specialist|customer|training|instructor|estimator)\b/i;
/** The text asks for the body, and has no word of working from anywhere else. One such line will do for a tradesperson, two for a site manager. */
export function bodyWork(title: string, text: string): boolean {
  if (DESK_TITLE.test(title) || FROM_AFAR.test(text)) return false;
  const kinds = new Set<string>((text.match(BODY_WORK) ?? []).map((m) => (/ladder/i.test(m) ? 'climb' : /attic|crawl|roof/i.test(m) ? 'crawl' : /job ?site/i.test(m) ? 'site' : /company/i.test(m) ? 'truck' : 'lift')));
  return kinds.size >= 2 || (BODY_TITLE.test(title) && ['climb', 'crawl', 'lift'].some((k) => kinds.has(k)));
}

/**
 * Painters, drivers and caregivers whose board ticked "remote" (or means "no fixed office"). Nobody paints from home, so
 * the job is on-site in the town it names. Null when the job names no town, says itself that it is remote, or isn't such work.
 */
export function handsOnPlaces(title: string, text: string, locations: string[]): string[] | null {
  if (!isHandsOn(title, text) && !boundToPlace(title, text) && !bodyWork(title, text)) return null;
  const towns = locations.filter((l) => !REMOTE_PLACE.test(l));
  return towns.some((l) => statesIn(l).length > 0) ? towns : null;
}

/** "Location: Remote", "Work Location: Remote (US)" on a line of its own, not "Remote or hybrid", "Remote/Field-based" or "Remote sites". */
const PLACE_REMOTE = /(?:^|\n|[.•*|] |- )\W{0,4}(?:(?:work|job|position|primary) )?(?:location|workplace(?: type)?|work (?:model|arrangement|setting|type))\s*:\s*(?:(?:fully|100%|u\.?s\.?a?\.?|united states)[ -])?remote\b(?![ -]?(?:sites?|locations?|areas?|camps?|mines?|villages?|friendly|eligible|options?|optional|possib\w*|work possib\w*|opportunit\w*)\b)(?!\s*(?:\/|or\b|and\b|&))(?![^\n]{0,80}\b(?:hybrid|on-?site|in[- ](?:office|person)|field|canada|uk|united kingdom|europe|emea|india|latam|apac)\b)/i;
const REMOTE_TEAM = /\b(?:we (?:are|['’]re)|we['’]re|as|is|a|an?|our) (?:a |proudly |fully |globally )*(?:fully remote|remote[- ]first|100% remote|all[- ]remote)\b|\bremote[- ]first (?:culture|company|workplace|environment|team|organization|work)\b/i;
const NATIONWIDE = /^\W*(?:(?:the )?united states(?: of america)?|u\.?s\.?a?\.?|nationwide|north america|(?:eastern|central|mountain|pacific|est|cst|mst|pst)(?: time)?(?: ?zone)?)\W*$/i;

/**
 * A job its board calls on-site whose own text says "Location: Remote", or whose place is only "United States" at a
 * company that calls itself remote-first. Never work done with the hands, nor a text that also asks for office days.
 */
export function remoteByText(title: string, text: string, locations: readonly string[]): boolean {
  if (isHandsOn(title, '') || ON_THE_SPOT.test(title) || TITLE_HYBRID.test(title) || /\bon-?site\b|\bin[- ](?:office|person)\b|\binstallation tech|\bwarehouse\b/i.test(title)) return false;
  if (!says(PLACE_REMOTE, text) && !(locations.length > 0 && locations.every((l) => NATIONWIDE.test(l)) && REMOTE_TEAM.test(text))) return false;
  if (says(NO_REMOTE, text) || SAYS_ONSITE.test(text) || PLACE_ONSITE.test(text) || says(SAYS_HYBRID, text) || THIS_HYBRID.test(text)) return false;
  return !OFFICE_DAYS.some((re) => re.test(text)) && !/\bnot (?:fully|100%|entirely|a) remote\b/i.test(text);
}

/** Short, stable, URL-safe id from a posting's identity (FNV-1a, 2×32 bits, base36). */
export function jobId(boardKey: string, sourceJobId: string): string {
  const s = `${boardKey}#${sourceJobId}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
  }
  return h1.toString(36).padStart(7, '0') + h2.toString(36).padStart(7, '0');
}

/** "acme-corp" → "Acme Corp" when a board reports no name. */
export function nameFromSlug(slug: string): string {
  return slug
    .replace(/[_-]+/g, ' ')
    .replace(/\b(inc|llc|careers|jobs|external)\b/gi, '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** "Scientist I" asking for five years is not a first job, whatever the company numbers it; "Entry-Level" and "Junior" mean it. */
const SAYS_ENTRY_IN_WORDS = /\b(new grad(uate)?|graduate|junior|jr\.?|entry[- ]level|early career|trainee|apprentice)\b/i;
const SAYS_ENTRY = /\b(new grad(uate)?|graduate|junior|jr\.?|entry[- ]level|early career|trainee|i|(level|tier) 1|l1|apprentice)\b|[a-z] 1$/i;

/** An "Associate" that starts at this much a year is no first job. */
const ENTRY_PAYS_UNDER = 100_000;

/** What may stand around such a name: hours, seasons, places in the building, the food or goods. Not "senior", "experienced", "certified". */
const AROUND_STARTER = String.raw`(?:full|part)[- ]time|ft|pt|prn|per diem|seasonal|temporary|temp|casual|on[- ]call|flex|weekends?|weekdays?|overnights?|nights?|days?|daytime|day time|evenings?|mornings?|am|pm|early|late|(?:1st|2nd|3rd|first|second|third|swing|graveyard|night|day|evening|morning)[- ]shifts?|shifts?|summer|winter|holiday|spring|fall|year[- ]round|immediate|new|general|bilingual|spanish|local|commercial|residential|hotel|restaurant|kitchen|stadium|arena|event|events|resort|casino|school|hospital|hospitality|banquet|retail|grocery|store|front[- ]end|cafe|café|bar|pool|beach|park|golf|country club|club|fitness|gym|spa|airport|warehouse|distribution center|dc|starbucks|in-store|in-home|in home|home|non[- ]medical|live-in|hourly|entry|floor|dining room|dining|lobby|office|outdoor|indoor|public area|student|union|w2|weekly pay|daily pay|and|or|the|our|for|at|of`;
/**
 * Work that people start with no experience, no license and no degree: a dishwasher, a cashier, a bagger. Their postings
 * seldom say "entry level", and "Mid level" over one is a joke; 'Entry level' is where a first-time worker looks. Servers,
 * cooks, receptionists, guards and drivers are not here: many of those postings do ask for a license or time in the work.
 */
const STARTER_ROLE = String.raw`(?!(?:[\w/]+ )*(?:drill\w*|exploration|engineering|design|sales|finance|it|legal|security|management|maintenance|flight|cabin|deck|leadership|clinical|project)\b)(?:[\w'’&-]+ ){1,3}(?:crew team|crew|team) members?|(?:[\w-]+ ){0,3}cleaners?|(?:[\w-]+ )?(?:[\w-]+)/clerks?|(?:grocery|store|front[- ]end|overnight|fresh cut produce|cut fruit|produce|deli)[ /-](?:night |nite |department )?clerks?|breakfast (?:attendants?|hosts?)|(?:service|automotive|car|trash|restaurant|kitchen|hotel|nightly trash) porters?|(?:lobby|kids club|donation|bistro|snack bar|outside services?|pickleball|banquet) attendants?|hospitality aides?|(?:aquatics?|pool|beach) lifeguards?|dish ?washers?|dish(?:washing)? (?:staff|crew|attendants?)|dish ?room (?:attendants?|workers?)|stewards?/dish ?washers?|bussers?|bus ?(?:persons?|boys?)|table bussers?|hosts?|hostess(?:es)?|(?:food|expo|(?:[\w-]+ )?parts) runners?|sanitation(?: (?:workers?|associates?|laborers?|crew))?|runners?|server assistants?|server'?s assistants?|barbacks?|bar backs?|cashiers?|cashier associates?|crew(?: members?)?|team members?|crew team members?|sandwich (?:artists?|makers?)|baristas?|to[- ]go(?: specialists?| servers?| attendants?| hosts?)?|(?:food|nutrition|cafeteria|dining|catering|culinary) (?:services? )?(?:workers?|attendants?|aides?|helpers?|assistants?)|dietary aides?|counter (?:attendants?|persons?|help|servers?)|concessions? (?:workers?|attendants?|stand workers?|cashiers?)|concessions|(?:ice cream|gelato) scoopers?|scoopers?|(?:deli|bakery|bakery/deli|deli/bakery|produce|grocery|meat|seafood|floral|front[- ]end|fuel center|fuel|courtesy|store|stock|dairy|frozen(?: food)?|general merchandise|gm|online grocery pick-?up|pick-?up|e-?commerce|click ?list|night stock|sales floor|retail|shoe|video) clerks?|(?:courtesy clerk/)?(?:grocery )?baggers?|stockers?|stock (?:associates?|persons?|team members?)|shelf stockers?|in-store shoppers?|personal shoppers?|(?:gas|fuel|service) station attendants?|brand rep(?:resentative)?s?|product demonstrators?|janitors?|janitorial (?:cleaners?|workers?|staff)|custodians?|custodial (?:workers?|staff|aides?)|cleaners?|(?:office|house|home) cleaners?|housekeepers?|housekeeping(?: (?:staff|attendants?|aides?|room attendants?|team members?|workers?))?|room (?:attendants?|cleaners?)|guest room attendants?|laundry (?:attendants?|workers?|aides?|staff)|house ?(?:persons?|men|man)|housekeeping house ?persons?|porters?|day porters?|lot (?:attendants?|porters?)|(?:public )?area attendants?|trash (?:valets?|collectors?)|valet trash (?:collectors?|attendants?)|valet(?: parking)?(?: attendants?)?|parking (?:lot )?attendants?|car ?wash(?: attendants?| team members?| crew)?|car wash(?:er)?s?|car detail(?:er)? attendants?|warehouse (?:workers?|laborers?|helpers?|clean(?:er|ers)|pickers?|packers?)|(?:package|baggage|freight) handlers?|(?:order )?(?:pickers?|packers?|pullers?|selectors?)|(?:picker|pick)s?[/ &]+pack(?:er)?s?|loaders?(?:/unloaders?)?|unloaders?|(?:truck )?loaders?|sorters?|general labou?r(?:ers?)?|labou?rers?|production (?:workers?|laborers?|helpers?)|factory workers?|movers?|caregivers?|care ?givers?|companions?|personal care (?:aides?|attendants?|assistants?)|direct support professionals?(?: dsp)?|dsp|school-age child ?care (?:assistants?|staff)|child ?care (?:assistants?|aides?)|lunch (?:aides?|monitors?)|life ?guards?|camp counselors?|(?:summer )?day camp counselors?|ride (?:operators?|attendants?)|(?:amusement|park|arcade|attractions?|game ?room) attendants?|ushers?|ticket (?:takers?|sellers?|attendants?)|(?:locker room|gym|fitness|pool|beach|towel|spa|restroom|facility|facilities|fitness floor) attendants?|grounds ?keepers?|(?:landscap(?:e|ing)|lawn care|lawn|construction|grounds|farm|harvest|nursery) (?:labou?rers?|crew members?|workers?|helpers?)|dog (?:bathers?|walkers?|washers?)|bathers?|pet (?:sitters?|bathers?)|kennel (?:attendants?|assistants?|workers?|staff|helpers?)|kennel tech(?:nician)?s?|(?:special needs )?bus (?:monitors?|aides?|attendants?)(?: #\d+)?|(?:school )?crossing guards?|(?:recess|cafeteria|playground) (?:monitors?|aides?)|yard staff|(?:[\w'’-]+ ){0,3}(?:food|pizza|mowing) crew(?: members?)?|pizza makers?|(?:environmental services?|cleaning(?: services?)?|evs) (?:aides?|workers?|attendants?|associates?)|(?:food (?:and|&) )?nutrition(?:al)? services? (?:aides?|workers?|assistants?|attendants?)|food service utility(?: workers?)?|(?:life ?)?caf[eé] staff|brewistas?|(?:beverage |golf )?cart attendants?|car detailers?|(?:service )?deli clerks?|meat/seafood clerks?`;
/** Said beside it, this asks for more: "Dietary Aide / Cook", "Caregiver (CNA, HHA)", "Team Member, CNC Operator". */
const ASKS_MORE = /\b(?:experienced|certified|certification|licensed?|skilled|senior|advanced|leads?|captain|trainer|supervis\w+|manage(?:r|ment)|ii+|iv|cook|chef|bartender|cdl|driver|technician|mechanic|machinist|operator|cnc|welder|carpenter|forklift|nurse|lpn|rn|cna|hha|hca|med passer|medication|coordinator|specialist|executive|head)\b/i;
/** "Memory Care Caregiver", "Child Care Center Housekeeper", "Pharmacy Cashier": where it is done changes nothing about these. */
const ANYWHERE_STARTER = String.raw`(?:(?!${ASKS_MORE.source}|\b(?:experience|legal|records?|evidence|cleared)\b)[\w'’&-]+ ){0,4}(?:caregivers?|cashiers?|dish ?washers?|housekeepers?|janitors?|custodians?|food service workers?|(?:locker|dressing|hotel|guest) room attendants?|lot (?:attendants?|porters?)|service porters?|groundskeepers?|groundspersons?|(?:party|event) hosts?|greeters?|kitchen (?:staff|assistants?|aides?|helpers?)|(?:bus/)?food runners?|housekeeping aids?|pickers?|packers?|car washers?)`;
const STARTER = new RegExp(String.raw`^(?:(?:${AROUND_STARTER})[ ,/&+]+)*(?:${STARTER_ROLE}|${ANYWHERE_STARTER})(?:[ ,/&+-]+(?:${AROUND_STARTER}|(?:front|back|heart) of (?:the )?house|${STARTER_ROLE}|${ANYWHERE_STARTER}))*\W*$`, 'i');
/** "Dishwasher", "Overnight Stocker - Store 114", "Kitchen | Dishwasher (Part-Time)": one of the first pieces names such work and none names more. */
export function isStarter(title: string): boolean {
  const pieces = title.replace(/\bmeat - seafood\b/i, 'meat/seafood').replace(/ [A-Z]{3}\d(?=$| \()/, '').replace(/ ?\+ ?tips\b| @ .*$| \$\d.*$/i, '').split(/\s[-–—|/:]\s|[()|;]|:\s|\s[-–—]|,\s|\/ |\s\//).map((x) => x.trim()).filter(Boolean);
  const at = pieces.slice(0, 3).findIndex((x) => STARTER.test(x));
  if (at < 0 || pieces.some((x) => ASKS_MORE.test(x) && !STARTER.test(x))) return false;
  return at === 0 || fieldOf(pieces[0]!) === 'other';
}

/**
 * The level a job is shown at. The title decides when it names one; the posting's own ask corrects it in the clear
 * cases only: a plain title that needs no experience is entry level, as is work people start with (`isStarter`), one that asks for 8+ years is senior, and
 * "Associate" or "Engineer I" asking for 3+ years is no entry job. A title that says its level in words ("Junior",
 * "Entry-Level", "Senior", "Manager") keeps it, but a "Junior" who needs 5 years or more is junior to that employer's
 * other people only, and an "Assembler III" at $12 an hour or asking for a year or two is no senior job: there the
 * number is the employer's own pay step.
 */
const JUNIOR = /\b(?:junior|jr\.?)(?![\p{L}\p{N}])/iu;
const PAY_STEP = /\b(?:iii|iv|level [345]|l3|(?<=[a-z)] )[345])\b/gi;
const STEP_PAYS_UNDER = 45_000;
export function levelFor(title: string, yearsMin: number | null, noExperience: boolean, yearlyMin = 0): Level {
  const named = levelOf(title);
  // A law firm's or a fund's "Associate" at $225k is years in.
  if (named === 'entry' && !noExperience && yearlyMin >= ENTRY_PAYS_UNDER && !SAYS_ENTRY.test(title)) return 'mid';
  if (named === 'mid') return noExperience || (!yearsMin && isStarter(title)) ? 'entry' : (yearsMin ?? 0) >= 8 && !/\bmid[- ]?(?:level|career)\b/i.test(title) ? 'senior' : 'mid';
  if (named === 'entry' && (yearsMin ?? 0) >= (!SAYS_ENTRY_IN_WORDS.test(title) ? 3 : JUNIOR.test(title) ? 5 : Infinity)) return 'mid';
  if (named === 'senior' && ((yearsMin !== null && yearsMin <= 2) || (yearlyMin > 0 && yearlyMin < STEP_PAYS_UNDER)) && ['mid', 'entry'].includes(levelOf(title.replace(PAY_STEP, ' ')))) return 'mid';
  return named;
}
