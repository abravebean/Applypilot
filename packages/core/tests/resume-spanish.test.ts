import { describe, expect, it } from 'vitest';
import { findDates } from '../src/onboard/dates.ts';
import { parseResume, textLines } from '../src/onboard/parse-resume.ts';
import { englishTitle } from '../src/onboard/spanish.ts';

/** Resumes in Spanish, read with their own words. Every person here is made up. */
const read = (text: string) => parseResume(textLines(text));
const jobs = (text: string) => read(text).master.experience.map((e) => [e.title, e.company, e.start, e.end, e.bullets.map((b) => b.text)]);
const CONTACT = 'Houston, TX | 555-555-0130 | rosa@example.com';

describe('a resume in Spanish', () => {
  it('with bullet marks: jobs, dates, schooling and skills', () => {
    const text = `Rosa Méndez\n${CONTACT}\n\nExperiencia laboral\nAyudante de cocina, Restaurante Ejemplo, Houston, TX\nenero 2021 - presente\n- Preparé verduras para 200 platos al día\nLimpiadora, Hotel Ejemplo, Houston, TX\nmarzo de 2018 a diciembre de 2020\n- Limpié 14 habitaciones por turno\n\nEducación\nEscuela Secundaria Ejemplo, 2015\n\nHabilidades\nTrabajo en equipo, limpieza`;
    expect(jobs(text)).toEqual([
      ['Ayudante de cocina', 'Restaurante Ejemplo', '2021-01', 'present', ['Preparé verduras para 200 platos al día']],
      ['Limpiadora', 'Hotel Ejemplo', '2018-03', '2020-12', ['Limpié 14 habitaciones por turno']],
    ]);
    const m = read(text).master;
    expect([m.education.map((e) => e.line), m.skills.flatMap((s) => s.items)]).toEqual([['Escuela Secundaria Ejemplo, 2015'], ['Trabajo en equipo', 'limpieza']]);
  });

  it('with none, in capitals, and references offered at the end', () => {
    const text = `JOSÉ RUIZ\n${CONTACT}\nOBJETIVO\nBusco trabajo en construcción.\nEXPERIENCIA\nConstructora Ejemplo\nAlbañil\n2019 - actualidad\nConstruí muros en 30 casas\nTechos Ejemplo\nTechador\n2015 - 2019\nInstalé techos de teja\nIDIOMAS\nEspañol, inglés\nReferencias disponibles a solicitud`;
    expect(jobs(text)).toEqual([
      ['Albañil', 'Constructora Ejemplo', '2019', 'present', ['Construí muros en 30 casas']],
      ['Techador', 'Techos Ejemplo', '2015', '2019', ['Instalé techos de teja']],
    ]);
    expect(read(text).master.summaries[0]!.text).toBe('Busco trabajo en construcción.');
  });
});

it.each([['Ene 2022 – Hoy', '2022-01', 'present'], ['agosto de 2019 hasta dic. 2020', '2019-08', '2020-12'], ['2018 al 2020', '2018', '2020'], ['Sept 2020 - la fecha', '2020-09', 'present']])('dates: %s', (text, start, end) => expect(findDates(text)).toMatchObject({ start, end }));

it.each([
  ['Ayudante de cocina', 'Kitchen Helper'], ['Auxiliar de enfermería', 'Nursing Assistant'], ['Cajera', 'Cashier'], ['Chofer de camión', 'Truck Driver'], ['Operador de montacargas', 'Forklift Operator'], ['Niñera', 'Nanny'], ['Guardia de seguridad', 'Security Guard'], ['Gerente de tienda', 'Store Manager'],
  ['Cashier', undefined], ['Contadores Ejemplo', undefined], ['Operator', undefined], ['Supervisor', undefined], ['Assistant Manager', undefined],
])('in English: %s', (title, english) => expect(englishTitle(title)).toBe(english));
