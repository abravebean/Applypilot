import { STATE_NAMES } from './states.ts';

/** Reading the places a posting names: which US states, and whether it is in the US at all. */

const US_WORDS = /\b(united[ -]states|estados unidos|midwest|new england(?! quarter)|mid-atlantic|pacific northwest|(?:west|east) coast|socal|chicagoland|puerto rico|hato rey|hato tejas|guam|u\.?s\.? virgin islands|american samoa|usa|u\.s\.a?\.?|remote,? united states|americas? remote)(?![\w])|\bu\.s\s/i;
const US_CODE = /(?<![A-Za-z])US(?![A-Za-z])/;
/** "San Juan, PR" is Puerto Rico; "Curitiba, PR" is the Brazilian state of Paraná. "Saint Thomas, Virgin Islands" is the US one. */
const US_ISLAND = /^(?!.*\b(curitiba|londrina|maringa|ponta grossa|cascavel|pinhais|foz do iguacu|parana)\b).*,\s*PR\b|^(?!.*(british|\bBVI\b|tortola|virgin gorda)).*\bvirgin islands\b|\b(?:saipan|pago pago|christiansted|frederiksted|dededo|barrigada|tamuning)\b/i;
/** "Harmon, GU", "St. Croix, VI": codes of the US islands, in capitals only. */
const ISLAND_CODE = /,\s*(?:GU|VI|MP)$/;
const NOT_US = /\b(?:non|outside(?: of)?(?: the)?|ex)[-\s]?(?:u\.?s\.?a?\.?|united states)(?![\w])/gi;
const INTL_WORDS = /\b(canada|mexico|brazil|argentina|colombia|chile|peru|uk|united kingdom|england|london|scotland|ireland|dublin|germany|berlin|munich|france|paris|spain|madrid|barcelona|portugal|lisbon|netherlands|amsterdam|belgium|switzerland|zurich|austria|vienna|italy|milan|poland|warsaw|krakow|romania|czech|prague|sweden|stockholm|norway|denmark|copenhagen|finland|estonia|ukraine|israel|tel aviv|turkey|istanbul|uae|dubai|saudi|egypt|nigeria|kenya|south africa|india|bangalore|bengaluru|hyderabad|mumbai|pune|delhi|gurgaon|chennai|pakistan|bangladesh|singapore|malaysia|indonesia|philippines|manila|vietnam|thailand|china|beijing|shanghai|shenzhen|hong kong|taiwan|taipei|japan|tokyo|korea|seoul|australia|sydney|melbourne|new zealand|toronto|vancouver|montreal|ontario|quebec|british columbia|emea|apac|latam|europe|costa rica|guatemala|uruguay|ecuador|dominican republic|greece|hungary|budapest|bulgaria|serbia|croatia|slovakia|slovenia|lithuania|vilnius|latvia|luxembourg|iceland|cyprus|qatar|kuwait|bahrain|morocco|ghana|sri lanka|nepal|cambodia|brussels|bucharest|helsinki|oslo|sao paulo|rio de janeiro)\b/i;
/** More countries, regions and cities, in English and as local boards write them. */
const INTL_MORE = /\b(lisboa|turkiye|ankara|russia|doha|amman|baghdad|colombo|northwest territories|yukon|nunavut|nederland|deutschland|osterreich|schweiz|suisse|espana|italia|brasil|polska|sverige|danmark|belgie|belgique|albania|algeria|armenia|azerbaijan|belarus|bolivia|bosnia|botswana|cameroon|czechia|el salvador|ethiopia|grand cayman|cayman islands|haiti|honduras|jamaica|kazakhstan|kosovo|guinea|conakry|kyrgyzstan|beirut|malta|mauritius|moldova|mongolia|montenegro|mozambique|myanmar|namibia|nicaragua|north macedonia|oman|paraguay|rwanda|senegal|tanzania|tunisia|uganda|united arab emirates|uzbekistan|venezuela|zambia|zimbabwe|latin america|european union|middle east|africa|nova scotia|new brunswick|newfoundland|manitoba|saskatchewan|alberta|abu dhabi|riyadh|jeddah|yerevan|kyiv|lviv|bangkok|kuala lumpur|auckland|cape town|johannesburg|nairobi|sofia|zagreb|tallinn|riga|kaunas|limassol|nicosia|utrecht|rotterdam|den haag|eindhoven|antwerp|ghent|bordeaux|toulouse|gothenburg|brisbane|osaka|ho chi minh|hanoi|jakarta|belfast|leeds|edinburgh|guadalajara|afghanistan|bahamas|barbados|belize|bermuda(?! (?:dunes|run))|bhutan|brunei|burkina faso|cote d'ivoire|ivory coast|curacao|fiji|gabon|greenland|guyana|iraq|laos|liberia|libya|liechtenstein|madagascar|malawi|maldives|monaco|papua new guinea|sierra leone|somalia|south sudan|sudan|suriname|syria|tajikistan|trinidad and tobago|turkmenistan|turks and caicos|yemen|antigua and barbuda|saint lucia|(?:saint|st\.?) vincent and the grenadines|(?:republic|dr|democratic republic) (?:of )?(?:the )?congo|panama(?! city)|panama city, panama|niger|viet nam)\b/i;
/** Cities abroad boards write with no country. Read only when no US state is named, so "Belgrade, MT" is safe. */
const INTL_CITIES = /\b(whanganui|whangarei|invercargill|tauranga|palmerston north|timaru|rotorua|waikato|taranaki|manawatu|hawkes bay|otago|apodaca|ramos arizpe|coahuila|san luis potosi|aguascalientes|nuevo leon|taoyuan|johor|hatay|nyon|roeselare|izegem|woerden|mannheim|pfaffikon|courchevel|svalbard|yangon|ulaanbaatar|surkhet|cox's bazar|grand est|dehradun|haldwani|hubbali|ambala|doddaballapura|cork|galway|limerick|mriehel|san giljan|sliema|gibraltar|guernsey|isle of man|minsk|belgrade|novi sad|skopje|bitola|sarajevo|podgorica|wroclaw|gdansk|szczecin|katowice|poznan|praha|brno|bratislava|porto|braga|liepaja|tartu|trondheim|bergen(?! county)|stavanger|malmo|reykjavik|aarhus|karlsruhe|essen|hennigsdorf|gstaad|zug|lausanne|basel|cannes|marseille|grenoble|milano|torino|bologna|mykonos|thessaloniki|kfar saba|ra'?anana|kazan|almaty|tashkent|king abdullah economic city|manama|muscat|lusaka|harare|pretoria|durban|kigali|kampala|addis ababa|accra|lagos|dakar|abidjan|phnom penh|vientiane|dhaka|karachi|lahore|islamabad|kathmandu|taichung|kaohsiung|macao|macau|quarry bay|niseko|kyoto|nagoya|fukuoka|busan|cebu|makati|penang|port moresby|christchurch|wellington nz|mount maunganui|adelaide|canberra|queretaro|monterrey|tijuana|montevideo|santiago|curitiba|porto alegre|belo horizonte|nassau(?! county)|bridgetown|bonaire|aruba|rep\.? ?dom|watford|etobicoke|north york|owen sound|oakville, on|rijswijk|schiphol|almere|groningen|tilburg|haarlem|arnhem|nijmegen|enschede|eindhoven|delft|merseyside|brighton and hove|rotorua|bay of plenty|taguig(?: city)?|quezon city|mandaluyong|pasig|lilongwe|blantyre|goma|juba|mogadishu|damascus|aleppo|osijek|walldorf|dortmund|yokohama|wien|baku|odesa|bamako|kinshasa|niamey|hongkong|hsin-?chu|wong chuk hang|aviano|pozzuoli|yverdon-les-bains|esch-sur-alzette|geel|navan|fl[aå]m|oamaru|goroka|hoofddorp|venlo|zoetermeer|reignier-esery|berekuso|buddasai|motherwell|hemel hempstead|red deer|orillia|tortola|ciudad de puebla|alcobendas|melrose arch|susono)\b/i;
/** A two-letter country at the end that no US state shares: "Dublin, IE", "Taipei, TW". */
const COUNTRY_IN_BRACKETS = /\((?:GB|UK|IE|FR|NL|PL|PT|DK|CZ|HU|RO|BG|GR|UA|TR|AE|NG|SG|MY|TH|VN|PH|JP|KR|CN|HK|TW|AU|NZ|BR|MX)\)\s*$/;
const COUNTRY_END = /,\s*(GB|UK|IE|FR|ES|IT|NL|BE|CH|AT|PL|PT|SE|NO|DK|FI|CZ|SK|HU|RO|BG|GR|HR|RS|LT|LV|EE|UA|TR|AE|SA|QA|EG|ZA|KE|NG|GH|SG|MY|TH|VN|PH|JP|KR|CN|HK|TW|AU|NZ|BR|MX|CL|PE|UY|CR)\s*$/;
/**
 * "Remote (IN)" is written by our own board readers from the board's country field, so it is India, never Indiana.
 * Only countries that hire through these boards; any other pair of letters is read as a state ("Remote (TX)").
 */
const REMOTE_IN = /\bremote \((GB|UK|IE|FR|ES|IT|NL|BE|CH|AT|PL|PT|SE|NO|DK|FI|CZ|SK|HU|RO|BG|GR|HR|RS|LT|LV|EE|UA|TR|AE|SA|QA|EG|ZA|KE|NG|GH|SG|MY|TH|VN|PH|JP|KR|CN|HK|TW|AU|NZ|BR|MX|CL|PE|UY|CR|CA|IN|DE|CO|AR|IL|MA|ID)\)/i;
const abroad = (place: string) =>
  SURELY_ABROAD.test(place) || REGION_THEN_COUNTRY.test(place) || INTL_WORDS.test(place) || INTL_MORE.test(place) || INTL_CITIES.test(place) || PROVINCE.test(place) || COUNTRY_END.test(place) || COUNTRY_IN_BRACKETS.test(place) || REMOTE_IN.test(place) || REMOTE_DASH.test(place) || OTHER_COUNTRY.test(place) || OTHER_SCRIPT.test(place) || COUNTRY3_END.test(place) || COUNTRY_FIRST.test(place) || Object.values(ABROAD).some((re) => re.test(place));
/** "BE, Roeselare - HQ": the country's code first. None is a state's. */
const COUNTRY_FIRST = /^(?:BE|NL|UK|GB|FR|CH|AT|PL|ES|IT|CZ|SG|JP|IE|SE|NO|DK|FI|HU|RO|AU|NZ|BR|MX),\s*\p{Lu}/u;
/** Written in another alphabet: "東京都中央区", "Київ". */
const OTHER_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Thai}\p{Script=Greek}]{2}/u;
/** Three-letter countries at the end: "Yokohama-shi, JPN", "San Salvador, SLV". */
const COUNTRY3_END = /(?:,\s*|^)(?:ARE|ARG|AUS|AUT|BEL|BHR|BHS|BRA|BRB|CAN|CUB|CYM|CHE|CHL|CHN|CRI|CZE|DEU|DNK|DOM|EGY|ESP|FIN|FRA|GBR|GRC|GTM|HKG|HND|HUN|IDN|IND|IRL|ISR|ITA|JAM|JOR|JPN|KEN|KOR|KWT|LBN|MAR|MEX|MYS|NGA|NIC|NLD|NOR|NZL|PAK|PER|PHL|POL|PRT|QAT|ROU|SAU|SGP|SLV|SWE|TCA|THA|TTO|TUR|TWN|UKR|VNM|ZAF)\s*$/;
/** Canadian provinces after a comma: none is a US state code. */
const PROVINCE = /,\s*(?:ON|BC|AB|QC|Qc|MB|SK|NS|NB|YT|NT|NU|PEI)\b|\bPrince Edward Island\b/;

/**
 * Country codes that are also state codes, with the places that decide it: "Bangalore, IN" is India, "Warsaw, IN" is
 * Indiana. A US town of the same name in that same state would be misread, so only names without one are listed.
 */
const ABROAD: Record<string, RegExp> = {
  IN: /\b(bangalore|bengaluru|hyderabad|mumbai|pune|delhi|gurgaon|gurugram|chennai|noida|kolkata|ahmedabad|jaipur|indore|kochi|coimbatore|karnataka|maharashtra|telangana|tamil nadu|haryana|kerala|gujarat|uttar pradesh)\b/i,
  DE: /\b(berlin|munich|munchen|hamburg|frankfurt|cologne|koln|dusseldorf|stuttgart|leipzig|dresden|nuremberg|nurnberg|hannover|darmstadt|biblis|bavaria|bayern)\b/i,
  IL: /\b(tel[ -]aviv|haifa|jerusalem|herzliya|petah tikva|ramat gan|ra'?anana|netanya|yokneam|rehovot)\b/i,
  CA: /\b(toronto|vancouver|montreal|ottawa|calgary|edmonton|mississauga|winnipeg|kitchener|quebec|halifax|burnaby|british columbia|alberta|zurich)\b|^canada,/i,
  CO: /\b(bogota|medellin|barranquilla|cartagena|cali)\b/i,
  AR: /\b(buenos aires|cordoba|rosario|mendoza)\b/i,
  MA: /\b(casablanca|rabat|marrakech|marrakesh|tangier|sao luis|imperatriz)\b/i,
  ID: /\b(jakarta|surabaya|bandung|bali)\b/i,
  GA: /\b(t'?bilisi|batumi)\b/i,
  TN: /\btunis\b/i,
  MI: /\bmilano\b|\bnaviglio\b/i,
  SC: /\b(florianopolis|joinville|blumenau|chapeco|criciuma|itajai|balneario camboriu)\b/i,
  AL: /\b(tirana|maceio|arapiraca)\b/i,
  PA: /\b(belem|ananindeua|santarem|maraba|parauapebas)\b/i,
  MS: /\b(campo grande|dourados|tres lagoas)\b/i,
  MD: /\bchisinau\b/i,
  MT: /\b(valletta|sliema|cuiaba|rondonopolis|varzea grande|sinop)\b/i,
  WA: /\b(perth|bassendean|welshpool|western australia|australia)\b/i,
};
/** Another country written out last: the letters before it are its own ("Várzea Grande, MT, Brazil"), and so is "Baja California". */
const OTHER_COUNTRY = /,\s*(?:brazil|brasil|australia|india|canada|mexico|argentina|colombia|germany|italy|spain|malaysia|philippines)\s*$|\bbaja california\b/i;
/** "Virginia Water, Richmond upon Thames, United Kingdom": the country last, after a town that isn't a US state or a big US city. */
const COUNTRY_LAST =
  /^(?:[^,;|]+,){1,3}\s*(?:united kingdom|verenigd koninkrijk|england|scotland|wales|(?:northern )?ireland|france|italia|poland|portugal|(?:the )?netherlands|belgium|switzerland|austria|sweden|norway|denmark|finland|romania|hungary|greece|bulgaria|serbia|croatia|czech republic|czechia|turkey|israel|united arab emirates|saudi arabia|south africa|egypt|nigeria|kenya|singapore|japan|china|south korea|taiwan|vietnam|thailand|indonesia|pakistan|bangladesh|sri lanka|new zealand|costa rica|chile|peru)\s*(?:\((?:hybrid|remote)\))?$/i;
/** "Remote - MX": a country no US state shares its letters with. */
const REMOTE_DASH = /\bremote\s*[-–,:]\s*(?:GB|UK|IE|FR|ES|IT|NL|BE|CH|PL|PT|SE|NO|DK|FI|CZ|HU|RO|BG|GR|HR|RS|LT|LV|EE|UA|TR|AE|EG|ZA|KE|NG|SG|MY|TH|VN|PH|JP|KR|CN|HK|TW|AU|NZ|BR|MX|CL|PE|UY|CR)\s*$/i;

/** Big cities boards often write with no state. Only names that mean one place to a US job seeker. */
const CITY_STATE: Array<[string, RegExp]> = [
  ['CA', /\b(san francisco|bay area|silicon valley|los angeles|san diego|palo alto|mountain view|menlo park|sunnyvale|san jose|santa clara|sacramento|oakland|irvine|torrance|long beach|huntington beach|fremont|san leandro|santa monica|redwood city|foster city|walnut creek|cupertino|san mateo|el segundo|hayward|alameda|ventura|costa mesa)\b/i],
  ['NY', /\b(nyc|brooklyn|bronx|manhattan(?! beach))\b/i],
  ['IL', /\bchicago\b/i],
  ['WA', /\b(seattle|bellevue|bothell|redmond|renton)\b/i],
  ['MA', /\b(boston|woburn|waltham(?! forest)|needham|danvers)\b/i],
  ['CO', /\bdenver\b/i],
  ['GA', /\b(atlanta|alpharetta)\b/i],
  ['TX', /\b(austin|dallas|houston|san antonio|lewisville|fort worth|dfw)\b/i],
  ['PA', /\b(philadelphia|pittsburgh)\b/i],
  ['FL', /\b(miami|tampa|orlando|jacksonville|fort lauderdale)\b/i],
  ['AZ', /\b(phoenix|scottsdale|tucson|tempe)\b/i],
  ['NC', /\b(charlotte|raleigh)\b/i],
  ['MD', /\b(baltimore|bethesda(?=\s*(?:$|[(,-])))\b/i],
  ['OH', /\b(cincinnati|cleveland|westerville|upper arlington)\b/i],
  ['IN', /\bindianapolis\b/i],
  ['WI', /\bmilwaukee\b/i],
  ['MO', /\b(?:st\.?|saint) louis\b/i],
  ['MN', /\bminneapolis\b/i],
  ['MI', /\bdetroit\b/i],
  ['NV', /\blas vegas\b/i],
  ['UT', /\b(salt lake city|provo|lehi)\b/i],
  ['NE', /\bomaha\b/i],
  ['ID', /\bboise\b/i],
  ['IA', /\bdes moines\b/i],
  ['KS', /\boverland park\b/i],
  ['VA', /\breston\b/i],
  ['TN', /\b(nashville|knoxville|chattanooga)\b/i],
];

const STATES = Object.entries(STATE_NAMES).map(([code, name]) => ({
  code,
  // "West Virginia" does not name Virginia, and "Kansas City" is mostly in Missouri.
  name: new RegExp(`${code === 'VA' ? '(?<!\\bwest )' : ''}\\b${name}\\b${code === 'KS' ? '(?! city)' : ''}`, 'i'),
  // Codes count after a comma, dash, slash or bracket ("Austin, TX", "Remote - CA", "NY/NJ", "(NY)") or after "US-".
  code1: new RegExp(`(?:[,(|/-]\\s*${code}\\b(?![-.](?!(?:[ECMPA]ST|[ECMP]T)\\b)\\w)|\\bUS[-, ]+${code}\\b)`),
  // Without one only at the end after a capitalized word ("Austin TX 78701") or at the start ("TX", "CA-San Diego").
  // "LA" is more often Los Angeles there, and "Remote OK" is not Oklahoma.
  code2: code === 'LA' ? null : new RegExp(`(?:\\b(?!(?:Remote|Hybrid|Onsite|Office) (?:OK|OR|IN|ME|HI)\\b)[A-Z][a-z]+\\.? ${code}(?:\\s+\\d{5}(?:-\\d{4})?)?\\s*$|^\\s*${code}(?:\\s*$|\\s*[-|,:]\\s*[A-Za-z]))`),
  // "Washington, PA", "Delaware, OH": a town named after a state.
  town: code === 'NY' ? null : new RegExp(`\\b${name},\\s*([A-Z]{2})\\b`, 'i'),
}));

/** Accents off, so "Bogotá", "München" and "Wrocław" match their plain spellings, and "IN_Bangalore" is two words. */
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').replace(/ø/g, 'o').replace(/Ø/g, 'O').replace(/_/g, ' ');

/** "New York, London, United Kingdom" is two places, one of them here. */
const namesBigPlace = (place: string): boolean => CITY_STATE.some(([, re]) => re.test(place)) || place.split(',').some((part) => STATES.some(({ name }) => name.exec(part)?.[0] === part.trim()));

/** "Barcelona, CT, ES", "Mannheim, BW, DE", "KA, IN": a region's letters, then a country's. CT is Catalonia there, not Connecticut. */
const REGION_THEN_COUNTRY = /(?:^|,\s*)(?:[A-Z]{2,3},\s*(?:ES|NL|AU|BR|MX|FR|IT|PL|CH|SE|BE|AT|PT|DK|NO|FI|JP|TH|TR|VN|CN)|(?:NDS|NRW|NW|BW|BY|HE|BB|RP|SN|NI|SH|TH|HH|HB|MV),\s*DE|(?:KA|GJ|MH|TG|TS|UP|DL|HR|KL|AP),\s*IN)\s*$/;
/** Abroad whatever else is read there: Washington in Tyne and Wear, "Bogota D.C. / DC / Colombia", "CA - Canada", "Houston, Greater Georgetown, Demerara", "Vadodara, GJ, IN", "Neumunster, Schleswig-Holstein, DE", "Chennai, TN", "Bilu, North District, IL" (Israel). */
const SURELY_ABROAD = /^washington,[^,]*\b(?:sunderland|tyne and wear)\b|^(?:california|washington),(?:[^,]+,)?\s*united kingdom$|\bbogota\b(?!,\s*(?:NJ|TN|New Jersey|Tennessee)\b)|^CA\s*[-–]\s*Canada$|\bdemerara\b|\bguyana\b|\bcanaria\b|,\s*(?:QC|ON|BC|AB|MB|SK|NS|NB|PE|NL),\s*CA$|,\s*(?:north|south|central|haifa|tel aviv|jerusalem)(?:ern)? district,\s*IL$|,\s*(?:MH|KA|TS|TG|TN|GJ|HR|UP|DL|RJ|WB|KL|PB|AP|MP|OR|KRN|MAH),\s*IN$|,\s*(?:schleswig.holstein|baden.w[^,]*|bavaria|bayern|hesse|hessen|saxony[^,]*|sachsen[^,]*|lower saxony|niedersachsen|north rhine.westphalia|nordrhein.westfalen|brandenburg|berlin|hamburg|bremen|thuringia|th[^,]{1,2}ringen|saarland|rhineland.palatinate|rheinland.pfalz|mecklenburg[^,]*),\s*DE$|^(?:chennai|coimbatore|madurai|vellore|sriperumbudur|tiruchirappalli),|^canada\s*[-–](?!.*\b(?:usa?|united states)\b)/i;

/** Towns, counties and streets with a state's name in theirs: "Missouri City, TX" is not in Missouri, nor "Port Washington, NY" in Washington. */
const STATE_IN_A_NAME = new RegExp(
  [
    String.raw`\b(?:missouri|michigan|virginia|nevada|ohio|arkansas|colorado(?=\s+city,\s*(?:az|tx|arizona|texas))) city\b`,
    String.raw`\b(?:oregon house|idaho springs|virginia gardens|missouri valley|maryland heights|iowa (?:colony|park)|tennessee colony|montana mines|new york mills|delaware water gap|camden wyoming)\b`,
    String.raw`\b(?:west new york|east texas|(?:west|new) wyoming|(?:north|east|new) washington|new (?:california|virginia))(?=,\s*[a-z])`,
    String.raw`\bwashington (?:depot|navy yard|grove|heights|mills|court ?house|boro(?:ugh)?|crossing|terrace|island|park|national airport|university|township|twp)\b`,
    String.raw`\b(?:fort|ft\.?|port|mount|mt\.?|point|old|lake|george|township of) washington\b`,
    String.raw`\b(?:${Object.values(STATE_NAMES).join('|')}) (?:county|parish|river|street|st\b(?!\.? ?louis)|avenue|ave|boulevard|blvd|road|rd|drive|square|sq)\b`,
  ].join('|'),
  'gi',
);
/** "Delaware, Ohio" and "Wyoming, Michigan, United States": towns named after a state, beside their own state written out. "Kansas, Missouri" may be both states. */
const TOWN_LIKE_A_STATE = new RegExp(
  `^\\s*(?:${[
    ['Delaware', 'Ohio'],
    ['Indiana', 'Pennsylvania'],
    ['California', 'Maryland|Missouri|Pennsylvania'],
    ['Nevada', 'Missouri|Iowa|Texas|Ohio'],
    ['Oregon', 'Ohio|Wisconsin|Illinois|Missouri'],
    ['Wyoming', 'Michigan|Minnesota|Ohio|Pennsylvania|Delaware|Illinois|Iowa|Rhode Island'],
    ['Virginia', 'Minnesota|Illinois'],
    ['Louisiana', 'Missouri'],
    ['Iowa', 'Louisiana'],
    ['Washington', 'Pennsylvania|Missouri|Illinois|Indiana|Iowa|Kansas|New Jersey|North Carolina|Georgia|Michigan|Connecticut|Oklahoma|Utah|Arkansas|Louisiana|Maine|New Hampshire|West Virginia'],
  ]
    .map(([town, states]) => `${town}(?=,\\s*(?:${states})\\s*(?:,|$))`)
    .join('|')})`,
  'i',
);

/** "Kenilworth, NJ - DC", "Falun, Sweden - DC": a data center. "San Francisco, CA, OR Anywhere in the U.S.": the word, not Oregon. */
const DATA_CENTER = /(,\s*(?!US|United)\p{Lu}[^,;|]*?)\s*- ?DC\s*$/u;
const OR_ELSE = /(?<=, [A-Z]{2}), OR(?= (?:Any|Remote|Work)\p{Ll}*\b)/u;

function statesInPlace(place: string): string[] {
  place = place.replace(DATA_CENTER, '$1').replace(OR_ELSE, ' or');
  if (SURELY_ABROAD.test(place) || REGION_THEN_COUNTRY.test(place)) return [];
  if (REMOTE_IN.test(place) || (!US_WORDS.test(place) && !US_CODE.test(place) && (OTHER_COUNTRY.test(place) || (COUNTRY_LAST.test(place) && !namesBigPlace(place))))) return [];
  if (/\bwashington,?\s*(d\.?\s?c\b|dist(?:rict|\.) of columbia)/i.test(place)) place = place.replace(/\bwashington,?\s*(d\.?\s?c\b\.?|dist(?:rict|\.) of columbia)/gi, ', DC');
  place = place.replace(STATE_IN_A_NAME, 'Town').replace(TOWN_LIKE_A_STATE, 'Town');
  const saysUs = US_WORDS.test(place) || US_CODE.test(place);
  const byCode = STATES.filter(({ code, code1, code2 }) => {
    if (!saysUs && ABROAD[code]?.test(place)) return false;
    if (code1.test(place)) return true;
    // "CA - Remote" and a bare "IN" could be the country. "MI" and "SC" are no country's that hires here.
    if (!code2?.test(place)) return false;
    return !(code in ABROAD && code !== 'MI' && code !== 'SC' && /^\s*[A-Z]{2}\s*(?:$|\W+remote\b)/i.test(place));
  }).map((s) => s.code);
  const byName = STATES.filter(({ code, name, town }) => {
    if (!name.test(place) || (!saysUs && ABROAD[code]?.test(place))) return false;
    const next = town?.exec(place)?.[1];
    return !(next && next !== code && byCode.length === 1 && byCode[0] === next);
  }).map((s) => s.code);
  const named = [...byCode, ...byName];
  if (named.length || abroad(place)) return named;
  return CITY_STATE.filter(([, re]) => re.test(place)).map(([code]) => code);
}

/** The same few thousand strings come back on every job, so each is read once. */
const STATES_IN = new Map<string, string[]>();

/** "Remote, not in California", "United States (Excluding AL, CO, LA)": the states it isn't in. */
const NOT_THERE = /\b(?:not in|excluding|except(?: for)?)\b[^)]*/gi;

/** US states a location string names: "Austin, TX", "Texas", "San Francisco", "Remote - US" (none). */
export function statesIn(location: string): string[] {
  let found = STATES_IN.get(location);
  if (!found) {
    found = [...new Set(plain(location.replace(NOT_THERE, ' ')).split(/[;|]/).flatMap(statesInPlace))].sort();
    STATES_IN.set(location, found);
  }
  return [...found];
}

export function countryOf(locations: string[]): 'us' | 'intl' | 'mixed' | 'unknown' {
  if (locations.length === 0) return 'unknown';
  let us = 0;
  let intl = 0;
  for (const raw of locations) {
    // "NOAM (Non USA)", "Non-US" say the opposite of US: drop them before looking for US words.
    const l = plain(raw).replace(NOT_US, ' ');
    const isUs = !SURELY_ABROAD.test(l) && !REGION_THEN_COUNTRY.test(l) && (statesIn(l).length > 0 || US_WORDS.test(l) || US_CODE.test(l) || US_ISLAND.test(l) || ISLAND_CODE.test(l));
    // "Remote - Outside of US" says where the job is not, and that is what a visitor here needs to know.
    const isIntl = !isUs && (l !== plain(raw) || abroad(l));
    if (isUs) us++;
    else if (isIntl) intl++;
  }
  if (us && intl) return 'mixed';
  if (us) return 'us';
  if (intl) return 'intl';
  return 'unknown';
}

/** "ABOUT US", "WHY WORK WITH US?": a heading, not the country. */
const HEADING_US = /\b(?:ABOUT|JOIN(?:ING)?|WITH|FOR|DRIVES?|CONTACT|MAKES?|BEHIND|CHOOSE|FOLLOW|TELL|EMAIL|CALL|SETS|JOINS|MEET|FIND|VISIT) US\b(?!\s?(?:[A-Z][a-z]|\d|[-$]))/g;
/** The text itself speaks of the US or US dollars. "US" in capitals only: "join us" is not a country. */
export const namesUs = (text: string): boolean => US_WORDS.test(text) || US_CODE.test(text.replace(HEADING_US, ' ')) || /\bU\.S\.|\bUSD\b/.test(text);
