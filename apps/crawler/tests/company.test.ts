import { describe, expect, it } from 'vitest';
import { nameCompanies, nameInText, tidyCompany } from '../src/company.ts';

describe('employer names', () => {
  it('drops the words that name the board, not the employer', () => {
    for (const [board, employer] of [
      ['Mayo Career Site US', 'Mayo Clinic'],
      ['Rubrik Job Board', 'Rubrik'],
      ['Horace Mann - Agent Opportunities', 'Horace Mann'],
      ['Careers at KKR', 'KKR'],
      ['Employment Opportunities at BuzzFeed, Inc.', 'BuzzFeed, Inc.'],
      ['OPEX Careers(EMEA)', 'OPEX'],
      ['MLB (Job Board Only)', 'MLB'],
      ['Default Career Page - Oak Diner', 'Default Career Page - Oak Diner'],
      ['Linamar Career Site - New', 'Linamar'],
      ['First Onsite - US', 'First Onsite'],
      ['Ensemble - Corporate', 'Ensemble'],
      ['Welcome to the Tarsanet Internal Career Center!', 'Tarsanet'],
      ['Costa Farms - Come Grow With Us!', 'Costa Farms'],
      ['NemoursCareerSite', 'Nemours'],
      ['Biotage 1708019070', 'Biotage'],
    ])
      expect(tidyCompany(board!)).toBe(employer);
  });

  it('leaves names that only look like it', () => {
    for (const name of ['Center for Employment Opportunities', 'Youth Opportunity Investments, LLC', 'Career Success Schools', 'Career.io', 'Unite Us', 'Rocket Lab USA', 'Full Circle Recruiting', 'Hidden Talent', 'Portal Space Systems', 'Visiting Angels - Auburn', 'City of Baltimore, Mayor’s Office of Employment Development', 'WM', 'Dairy Queen 18968', 'Stanley 1913', 'Welcome to the Jungle', 'omni:us'])
      expect(tidyCompany(name)).toBe(name);
  });

  it('repairs codes left in a name', () => {
    expect(tidyCompany('Sally\\u2019s Apizza')).toBe('Sally’s Apizza');
    expect(tidyCompany('Startek&reg;')).toBe('Startek');
    expect(tidyCompany('Monday.Com')).toBe('Monday.com');
    expect(tidyCompany('Iwoca.Co.Uk')).toBe('Iwoca.co.uk');
  });

  it('a board with no employer in its name goes by its address', () => {
    for (const name of ['Internal Job Board', 'Career Page', 'Default', 'Default Career Page - All Jobs', 'Third-Party Job Posts']) expect(tidyCompany(name, 'oak-diner')).toBe('Oak Diner');
    expect(tidyCompany('Third-Party Job Posts', 'cloudbedsthirdpartyboard')).toBe('Cloudbeds');
    expect(tidyCompany('Internal Job Board', 'internaljobsatlush')).toBe('Lush');
    // An address that is only an id says nothing: the board's name stays.
    for (const slug of ['', '05483f00-ed23-4bd5-81cf-357dd783b559', 'ebtw.fa.us2']) expect(tidyCompany('Career Page', slug)).toBe('Career Page');
  });

  it('one glued word is written the way the postings write it', () => {
    expect(nameInText('Mainspringenergy', ['At Mainspring Energy we build. See www.mainspringenergy.com', 'Mainspring Energy is hiring. MAINSPRING ENERGY'])).toBe('Mainspring Energy');
    expect(nameInText('Lifestance', ['LifeStance Health is growing'])).toBe('LifeStance');
    expect(nameInText('Homeforall', ['Home for All helps families', 'Home for All'])).toBe('Home for All');
    // Said once in many postings, written small, or not at all: the name stays.
    expect(nameInText('Together', ['to get her there', 'to get her'])).toBeNull();
    expect(nameInText('Bluedoor', ['a Blue Door', 'nothing', 'nothing'])).toBeNull();
    expect(nameInText('Blue Door', ['Blue Door Blue Door'])).toBeNull();
  });

  it('every posting of a board gets the same name, and unchanged ones are the same object', () => {
    const job = (company: string, description: string) => ({ company, description, board: 'lever:mainspringenergy' });
    const jobs = [job('Mainspringenergy', 'Mainspring Energy builds. Join Mainspring Energy.'), job('Mainspringenergy', ''), job('Oak Diner', '')];
    const named = nameCompanies(jobs);
    expect(named.map((j) => j.company)).toEqual(['Mainspring Energy', 'Mainspring Energy', 'Oak Diner']);
    expect(named[2]).toBe(jobs[2]);
  });
});
