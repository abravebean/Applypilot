/**
 * Resumes written in Spanish: the names jobs go by, and what an English posting calls them. A fixed list, longest first.
 * The resume itself is never translated; only the job titles it is matched by are.
 */
const JOBS: Array<[spanish: string, english: string]> = [
  ['ayudante general', 'General Laborer'], ['ayudante de cocina|auxiliar de cocina', 'Kitchen Helper'], ['ayudante de (?:construcci[oó]n|albañil)', 'Construction Laborer'], ['ayudante|auxiliar de almac[eé]n|almacenista|bodeguer[oa]', 'Warehouse Associate'],
  ['auxiliar de enfermer[ií]a|asistente de enfermer[ií]a', 'Nursing Assistant'], ['asistente (?:administrativ[oa]|de oficina)|auxiliar administrativ[oa]|secretari[oa]', 'Administrative Assistant'], ['asistente m[eé]dic[oa]', 'Medical Assistant'], ['asistente dental', 'Dental Assistant'], ['auxiliar|asistente', 'Assistant'],
  ['cocinero|cocinera', 'Cook'], ['meser[oa]|camarer[oa]', 'Server'], ['lavaplatos', 'Dishwasher'], ['cajer[oa]', 'Cashier'], ['panader[oa]', 'Baker'], ['carnicer[oa]', 'Butcher'], ['cantiner[oa]', 'Bartender'],
  ['camarista|mucama|recamarera|ama de llaves', 'Housekeeper'], ['limpiador|limpiadora|personal de limpieza|conserje', 'Cleaner'],
  ['camioner[oa]|(?:chofer|conductor|conductora) de cami[oó]n', 'Truck Driver'], ['repartidor|repartidora', 'Delivery Driver'], ['chofer|conductor|conductora', 'Driver'], ['(?:operador|operadora) de montacargas|montacarguista', 'Forklift Operator'], ['(?:operador|operadora) de m[aá]quinas?|operador|operadora', 'Machine Operator'],
  ['empacador|empacadora', 'Packer'], ['ensamblador|ensambladora', 'Assembler'], ['obrer[oa]|pe[oó]n', 'Laborer'], ['albañil', 'Mason'], ['carpinter[oa]', 'Carpenter'], ['electricista', 'Electrician'], ['plomer[oa]|fontaner[oa]', 'Plumber'], ['pintor|pintora', 'Painter'], ['soldador|soldadora', 'Welder'], ['mec[aá]nic[oa]', 'Mechanic'], ['jardiner[oa]', 'Landscaper'], ['techador|techadora', 'Roofer'],
  ['t[eé]cnic[oa] de mantenimiento|trabajador(?:a)? de mantenimiento', 'Maintenance Technician'], ['t[eé]cnic[oa]', 'Technician'],
  ['enfermer[oa]', 'Nurse'], ['cuidador|cuidadora', 'Caregiver'], ['niñer[oa]', 'Nanny'], ['maestr[oa]|profesor|profesora', 'Teacher'],
  ['recepcionista', 'Receptionist'], ['vendedor|vendedora', 'Sales Associate'], ['contador|contadora', 'Accountant'], ['guardia(?: de seguridad)?', 'Security Guard'], ['ingenier[oa]', 'Engineer'], ['programador|programadora', 'Software Developer'],
  ['gerente de (?:tienda|restaurante)', 'Store Manager'], ['gerente', 'Manager'], ['supervisor de limpieza|supervisora de limpieza', 'Cleaning Supervisor'], ['costurer[oa]', 'Seamstress'], ['peluquer[oa]|estilista', 'Hair Stylist'], ['barber[oa]', 'Barber'], ['traductor|traductora', 'Translator'],
];
const FOUND = JOBS.map(([es, en]) => [new RegExp(`^(?:${es})(?![\\p{L}])`, 'iu'), en] as const);

/** What an English posting calls a job named in Spanish; undefined when it isn't one we know. "Supervisor" and "Operator" alone are English too. */
export const englishTitle = (title: string): string | undefined => FOUND.find(([re]) => re.test(title.trim()))?.[1];

/** "Preparé verduras", "Atendía clientes", "Responsable de ...": what was done, in Spanish. */
export const DID_SPANISH = /^(?:\p{Lu}\p{Ll}*(?:é|í|aba|ía|amos|imos)|Responsable|Encargad[oa]) \S/u;

const SKILLS: Array<[spanish: RegExp, english: string]> = [
  [/servicio al cliente|atenci[oó]n al cliente/i, 'customer service'], [/montacargas/i, 'forklift'], [/biling[uü]e/i, 'bilingual'], [/español/i, 'Spanish'], [/trabajo en equipo/i, 'teamwork'],
  [/caja registradora/i, 'cash register'], [/manejo de (?:efectivo|dinero)/i, 'cash handling'], [/limpieza/i, 'cleaning'], [/primeros auxilios/i, 'first aid'], [/licencia de (?:conducir|manejar)/i, "driver's license"], [/almac[eé]n/i, 'warehouse'], [/soldadura/i, 'welding'], [/contabilidad/i, 'accounting'],
];
/** The skills a Spanish line names, as English postings ask for them. */
export const englishSkills = (text: string): string[] => SKILLS.filter(([re]) => re.test(text)).map(([, en]) => en);
