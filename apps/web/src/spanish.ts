/**
 * Searches typed in Spanish. The postings are nearly all in English, so "cajero" looks for a cashier and "medio tiempo"
 * is the part-time filter. A fixed word list in the page: no translation service, and nothing typed leaves the browser.
 */

/** Words for jobs and workplaces, without accents, and what an English posting calls them. */
const WORDS: Record<string, string[]> = {
  'cajero cajera cajeros cajeras': ['cashier'], 'cocinero cocinera cocineros cocineras': ['cook'], cocina: ['kitchen', 'cook'],
  'mesero mesera meseros meseras camarero': ['@server', 'waiter', 'waitress'], camarera: ['@server', 'waitress', 'room attendant', 'housekeep'], lavaplatos: ['dishwasher'], 'panadero panadera': ['baker', 'bakery'], 'carnicero carnicera': ['butcher', 'meat cutter'],
  restaurante: ['restaurant'], 'tienda tiendas': ['store', 'retail'], 'limpieza limpiador limpiadora': ['cleaner', 'cleaning', 'janitor', 'custodian', 'housekeep'], 'mucama camarista': ['housekeep', 'room attendant'], conserje: ['janitor', 'custodian'],
  'chofer choferes conductor conductora conductores': ['driver'], 'camionero camioneros camion camiones': ['truck driver', 'cdl', 'truck'], 'repartidor repartidora entregas': ['delivery'], montacargas: ['forklift'],
  'almacen bodega': ['warehouse'], 'empacador empacadora empaque': ['packer', 'packag'], 'operador operadora': ['operator'], 'ensamblador ensambladora': ['assembl'], 'fabrica produccion': ['production', 'manufacturing', 'factory'],
  construccion: ['construction'], 'obrero obrera obreros peon': ['laborer', 'labor'], albanil: ['mason', 'concrete'], 'carpintero carpintera': ['carpenter'], electricista: ['electrician'], 'plomero plomeros fontanero': ['plumber'],
  'pintor pintora': ['painter'], 'soldador soldadora soldadores': ['welder'], 'mecanico mecanica mecanicos': ['mechanic'], 'jardinero jardineria jardineros': ['landscap', 'groundskeep'], mantenimiento: ['maintenance'],
  'enfermero enfermera enfermeros enfermeras enfermeria': ['nurse', 'nursing'], 'cuidador cuidadora cuidadores': ['caregiver', 'home health aide', 'home care'], medico: ['medical', 'physician'], farmacia: ['pharmacy'], dentista: ['dentist', 'dental'],
  'maestro maestra maestros maestras profesor profesora': ['teacher'], 'ninera nineras': ['nanny', 'babysitter', 'child care', 'childcare'], escuela: ['school'],
  recepcionista: ['receptionist', 'front desk'], secretaria: ['secretary', 'administrative assistant'], 'oficina oficinas': ['office', 'administrative'], asistente: ['assistant'], 'ayudante ayudantes': ['helper', 'assistant', 'laborer', 'prep cook'], auxiliar: ['assistant', 'aide'], 'gerente gerentes': ['manager'],
  'vendedor vendedora vendedores ventas': ['sales'], 'contador contadora contable contabilidad': ['accountant', 'accounting'], 'abogado abogada': ['attorney', 'lawyer'], 'ingeniero ingeniera': ['engineer'], 'programador programadora': ['software', 'developer'],
  'guardia guardias': ['security guard', 'security officer', 'guard'], seguridad: ['security'], servicio: ['service'], 'cliente clientes': ['customer', 'client'], 'traductor traductora': ['translator'], interprete: ['interpreter'],
  'peluquero peluquera estilista': ['stylist', 'barber'], 'costurera costurero': ['sewing', 'seamstress'], 'bilingue bilingues': ['bilingual', 'spanish'], espanol: ['spanish', 'bilingual'],
  cuidado: ['care ', 'caregiver', 'childcare'], 'ninos ninas nino nina': ['child', 'kids', 'nanny', 'preschool', 'daycare'], 'ancianos ancianas mayores': ['caregiver', 'senior', 'elder', 'home care', 'home health aide'],
  'casa casas': ['house', 'home', 'residential'], 'noche noches nocturno nocturna': ['night', 'overnight'], 'maquina maquinas maquinaria': ['machine'], 'mudanza mudanzas': ['mover', 'moving'], 'techador techadores techos': ['roofer', 'roofing technician', 'roofing installer', 'roofing laborer', 'roofing helper', 'roofing foreman', 'roof technician', 'roofing service technician'],
  lavanderia: ['laundry'], 'barbero barbera': ['barber'], supermercado: ['grocery', 'supermarket'], 'mensajero mensajera': ['courier'],
};
const ENGLISH = new Map(Object.entries(WORDS).flatMap(([es, en]) => es.split(' ').map((w) => [w, en] as const)));
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** What an English posting says for a Spanish word; undefined for any other word. */
export const englishFor = (word: string): string[] | undefined => {
  const w = plain(word);
  return ENGLISH.get(w) ?? (w.endsWith('s') ? (ENGLISH.get(w.slice(0, -1)) ?? ENGLISH.get(w.slice(0, -2))) : undefined); // "electricistas", "pintores"
};

/** Little words of a Spanish search, never what is looked for. "de" and "en" count only beside a Spanish word: DE is Delaware. */
export const SPANISH_SMALL = new Set(['a', 'al', 'busco', 'cerca', 'con', 'de', 'del', 'el', 'empleo', 'empleos', 'en', 'la', 'las', 'los', 'mi', 'para', 'por', 'que', 'trabajo', 'trabajos', 'un', 'una', 'y']);

/** Phrases the filters know, in the words the sentence reader reads. */
const PHRASES: Array<[RegExp, string]> = [
  [/\b(?:de |a )?(?:medio tiempo|tiempo parcial|media jornada)\b/g, 'part-time'],
  [/\b(?:de |a )?(?:tiempo completo|jornada completa)\b/g, 'full-time'],
  [/\bsin (?:ninguna )?experiencia\b/g, 'no experience'],
  [/\bsin (?:titulo|estudios|diploma)\b/g, 'no degree'],
  [/\b(?:sin (?:trabajar )?(?:los )?fines de semana|fines de semana libres|(?:de )?lunes a viernes)\b/g, 'weekends off'],
  [/\b(?:los )?fines de semana\b/g, 'weekends'],
  [/\b(?:trabajos?|empleos?) en (?:mi )?casa\b/g, 'remote jobs'],
  [/\b(?:remotos?|remotas?|desde (?:mi |la )?casa)\b/g, 'remote'],
  [/\b(?:bien pagad[oa]s?|mejor pagad[oa]s?)\b/g, 'high paying'],
  [/\bcerca de\b/g, 'near'],
];
const MARKERS = /\b(?:trabajos?|empleos?|busco)\b/;

/**
 * A Spanish search with its filter phrases in English and its little words gone, for the sentence reader. The job words
 * stay as typed: the search knows them. Null when the text isn't Spanish.
 */
export function readSpanish(text: string): string | null {
  // Accents off, letter for letter, so what is left keeps the person's own capitals ("Dallas", "TX").
  let t = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
  let spanish = MARKERS.test(t.toLowerCase()) || t.split(/[^\p{L}]+/u).some((w) => englishFor(w));
  for (const [re, en] of PHRASES) {
    t = t.replace(new RegExp(re.source, 'gi'), () => {
      spanish ||= en !== 'near' && en !== 'remote';
      return en;
    });
  }
  if (!spanish) return null;
  return t
    .replace(/\ben (?=\p{L})/giu, 'in ')
    .replace(/\b(?:trabajos?|empleos?|busco|de|del|el|la|las|los|para|con|un|una|y)\b(?= )/g, ' ')
    .replace(/\b(?:trabajos?|empleos?|busco)$/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * What application forms ask, in English as they say it, and what it means. Explained only: what to answer is the
 * person's, and nothing here is legal advice.
 */
export const FORM_WORDS: Array<{ title: string; rows: Array<[english: string, spanish: string]> }> = [
  {
    title: 'Tus datos',
    rows: [
      ['First name / Last name', 'Nombre / Apellidos'],
      ['Legal name', 'Tu nombre como está en tus documentos oficiales'],
      ['Street address, ZIP code', 'Calle y número, código postal'],
      ['Phone number, Area code', 'Teléfono; el “area code” son los tres primeros números'],
      ['Emergency contact', 'A quién llamar si te pasa algo'],
      ['How did you hear about us?', '¿Cómo te enteraste de este trabajo?'],
    ],
  },
  {
    title: 'Horario y pago',
    rows: [
      ['When can you start?', '¿Cuándo puedes empezar?'],
      ['Availability', 'Los días y las horas en que puedes trabajar'],
      ['Shift: day, night, overnight', 'Turno: de día, de noche, de madrugada'],
      ['Full-time / Part-time', 'Tiempo completo / Medio tiempo'],
      ['Desired pay, Salary expectations', 'Cuánto quieres ganar'],
      ['Overtime', 'Horas extra'],
      ['Reliable transportation', 'Una forma segura de llegar al trabajo, propia o no'],
    ],
  },
  {
    title: 'Tu experiencia',
    rows: [
      ['Resume, Cover letter', 'Currículum, carta de presentación'],
      ['Work history, Previous employer', 'Trabajos anteriores, empresa anterior'],
      ['Reason for leaving', 'Por qué dejaste ese trabajo'],
      ['May we contact this employer?', '¿Podemos llamar a esa empresa?'],
      ['References', 'Personas que pueden hablar de tu trabajo'],
      ['High school diploma or GED', 'Diploma de secundaria o su equivalente'],
    ],
  },
  {
    title: 'Preguntas legales',
    rows: [
      ['Are you legally authorized to work in the United States?', '¿Tienes permiso legal para trabajar en Estados Unidos?'],
      ['Will you now or in the future require sponsorship?', '¿Necesitas, o vas a necesitar, que la empresa te patrocine una visa?'],
      ['Are you at least 18 years old?', '¿Tienes 18 años o más?'],
      ['Background check', 'Revisión de antecedentes'],
      ['Drug screen, Drug test', 'Prueba de drogas'],
      ['Voluntary self-identification', 'Preguntas sobre raza, sexo, discapacidad o servicio militar. Son voluntarias'],
      ['Signature, I certify', 'Tu firma: dices que todo lo que escribiste es verdad'],
    ],
  },
];
