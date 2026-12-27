import { describe, expect, it } from 'vitest';
import { asWritten, calmName, nameByStart, nameCompanies, nameInAbout, nameInText, nameOfAddress, notPublic, tidyCompany } from '../src/company.ts';

describe('employer names', () => {
  it('drops the words that name the board, not the employer', () => {
    for (const [board, employer] of [
      ['Mayo Career Site US', 'Mayo Clinic'],
      ['Rubrik Job Board', 'Rubrik'],
      ['Horace Mann - Agent Opportunities', 'Horace Mann'],
      ['Careers at KKR', 'KKR'],
      ['Working at Signature Aviation', 'Signature Aviation'],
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
      ['Wilson Elser - Attorneys', 'Wilson Elser'],
      ['Constangy Brooks Smith & Prophete, LLP ATTY', 'Constangy Brooks Smith & Prophete, LLP'],
      ['Senior Helpers - Nations Parent Account', 'Senior Helpers'],
      ['Grande Aire - Company Set', 'Grande Aire'],
      ['Cherry County Hospital and Clinic- Main CCHpage', 'Cherry County Hospital and Clinic'],
      ['Aqua Tots Swim School - Aqua Tots Novi, LLC', 'Aqua Tots Swim School'],
      ['N9149 - The Maryland School for the Blind', 'The Maryland School for the Blind'],
    ])
      expect(tidyCompany(board!)).toBe(employer);
  });

  it('leaves names that only look like it', () => {
    for (const name of ['Center for Employment Opportunities', 'Youth Opportunity Investments, LLC', 'Career Success Schools', 'Career.io', 'Unite Us', 'Rocket Lab USA', 'Full Circle Recruiting', 'Hidden Talent', 'Portal Space Systems', 'Visiting Angels - Auburn', 'City of Baltimore, Mayor’s Office of Employment Development', 'WM', 'Stanley 1913', 'Welcome to the Jungle', 'omni:us'])
      expect(tidyCompany(name)).toBe(name);
  });

  it('repairs codes left in a name', () => {
    expect(tidyCompany('Sally\\u2019s Apizza')).toBe('Sally’s Apizza');
    expect(tidyCompany('\u200eConnectWise')).toBe('ConnectWise');
    expect(tidyCompany('Startek&reg;')).toBe('Startek');
    expect(tidyCompany('Always Best Care Senior Services -')).toBe('Always Best Care Senior Services');
    // A second board's number, and a name that has one of its own.
    expect(tidyCompany('Asapp 2', 'asapp-2')).toBe('Asapp');
    expect(tidyCompany('Studio 2', 'studio2')).toBe('Studio 2');
    expect(tidyCompany('VersiTech \\/ Bold Payments \\/ Tonic')).toBe('VersiTech / Bold Payments / Tonic');
    expect(tidyCompany('Monday.Com')).toBe('Monday.com');
    expect(tidyCompany('Iwoca.Co.Uk')).toBe('Iwoca.co.uk');
  });

  it('a board with no employer in its name goes by its address', () => {
    for (const name of ['Internal Job Board', 'Career Page', 'Default', 'Default Career Page - All Jobs', 'Third-Party Job Posts']) expect(tidyCompany(name, 'oak-diner')).toBe('Oak Diner');
    expect(tidyCompany('Third-Party Job Posts', 'cloudbedsthirdpartyboard')).toBe('Cloudbeds');
    expect(tidyCompany('Internal Job Board', 'internaljobsatlush')).toBe('Lush');
    // An address that is only an id says nothing, and "Career Page" is nobody's employer.
    for (const slug of ['', '0a1b2c3d-ed23-4bd5-81cf-357dd783b559', 'abcd.fa.us2']) expect(tidyCompany('Career Page', slug)).toBe('Employer not named');
  });

  it('a buyer’s or holding company’s name gives way to the one in the postings', () => {
    expect(tidyCompany('IPP Buyer Acquisition LLC', '319ad4a2-e472-4787-97ec-d496885b4010')).toBe('Independent Pet Partners');
    expect(tidyCompany('Withclutch', 'withclutch')).toBe('Clutch');
  });

  it('an address stands for one employer on one system, and may be another somewhere else', () => {
    expect(tidyCompany('Rothys', 'rothys', 'ashby:rothys')).toBe("Rothy's");
    expect(tidyCompany('Ppmi', 'ppmi', 'lever:ppmi')).toBe('Planned Parenthood of Michigan');
    expect(tidyCompany('PPMI', 'ppmi', 'bamboohr:ppmi')).toBe('PPMI');
    expect(nameCompanies([{ company: 'Dsi', board: 'lever:dsi', description: '' }])[0]!.company).toBe('Design Solutions & Integration');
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

  it('drops what an address adds to a name the postings write without it', () => {
    expect(nameByStart('Scribdinc', ['About Scribd: we read.', 'Join Scribd today', 'nothing'])).toBe('Scribd');
    expect(nameByStart('Ironcladhq', ['At Ironclad, contracts work.'])).toBe('Ironclad');
    expect(nameByStart('Tamarindbio', ['ABOUT TAMARIND: we'])).toBe('Tamarind');
    // "NASA" is not the credit union, and once in many postings is not the name.
    expect(nameByStart('Nasafcu', ['At NASA we bank'])).toBeNull();
    expect(nameByStart('Nabihealth', ['About Nabi', 'x', 'y'])).toBeNull();
    expect(tidyCompany('Skillbench Com', 'skillbench-com')).toBe('Skillbench');
    expect(tidyCompany('Typesafe Ai', 'typesafe-ai')).toBe('Typesafe AI');
    expect(tidyCompany('Generic', 'eiqu.fa.us6')).toBe('Shore Medical Center');
    expect(tidyCompany('Fehrandpeers', 'fehrandpeers')).toBe('Fehr & Peers');
  });

  it('every posting of a board gets the same name, and unchanged ones are the same object', () => {
    const job = (company: string, description: string) => ({ company, description, board: 'lever:mainspringenergy' });
    const jobs = [job('Mainspringenergy', 'Mainspring Energy builds. Join Mainspring Energy.'), job('Mainspringenergy', ''), job('Oak Diner', '')];
    const named = nameCompanies(jobs);
    expect(named.map((j) => j.company)).toEqual(['Mainspring Energy', 'Mainspring Energy', 'Oak Diner']);
    expect(named[2]).toBe(jobs[2]);
  });
  it('drops a chain’s store numbers and what a board is called', () => {
    for (const [raw, want] of [
      ['IHOP 3024 Bryan', 'IHOP Bryan'], ['The UPS Store #3814', 'The UPS Store'], ['The UPS Store #0318, #6132, #5901', 'The UPS Store'], ['The UPS Store Mount Pocono #5501', 'The UPS Store Mount Pocono'],
      ['Precision Tune Auto Care - 2430 Tune Inc', 'Precision Tune Auto Care'], ["Cactus Jack's Auto - 2440 W Camelback RD", "Cactus Jack's Auto"], ['Dairy Queen 18968', 'Dairy Queen'],
      ['SendCutSend Inc [175255]', 'SendCutSend Inc'], ['168636 - Stone Environmental, Inc.', 'Stone Environmental, Inc.'], ['Raft Company Website', 'Raft'], ['McClure Oil Corporation - McClure Website', 'McClure Oil Corporation'],
      ['Rice University Minimal Template', 'Rice University'], ['Azra Games - Open Application', 'Azra Games'], ['3D Glass Solutions, Inc-', '3D Glass Solutions, Inc'], ["Teddy Morse's Cowboy Harley - Davidson of Alamo City", "Teddy Morse's Cowboy Harley-Davidson of Alamo City"],
      ['401 Auto', '401 Auto'], ['700 Credit', '700 Credit'], ['Bank of 1889', 'Bank of 1889'], ['The Website Company', 'The Website Company'], ['Liquid I.V.', 'Liquid I.V.'],
    ])
      expect(tidyCompany(raw!)).toBe(want);
    expect(notPublic('DemoCorp')).toBe(true);
  });
  it('writes a shouted name in normal case, each word as the postings do', () => {
    const texts = ['At OptConnect we connect things. OPTCONNECT is hiring.', 'UCLA is a university, and UCLA cares.'];
    for (const [raw, want] of [
      ['OPTCONNECT MANAGEMENT, LLC', 'OptConnect Management, LLC'], ['UCLA HEALTH', 'UCLA Health'], ['YOUNG MENS CHRISTIAN ASSOCIATION OF SOUTH HAMPTON', 'Young Mens Christian Association of South Hampton'],
      ['C.A.C. INDUSTRIES, INC.', 'C.A.C. Industries, Inc.'], ['HTO EMP LLC', 'HTO EMP LLC'], ["MEN'S WEARHOUSE", "Men's Wearhouse"], ['BANK OF BRIDGER N A', 'Bank of Bridger N A'],
    ])
      expect(calmName(raw!, texts)).toBe(want);
  });
});

describe('boards that are not for the public', () => {
  it.each([
    'Internal Job Board',
    'XXXXDNUXXXX Elite Hospital Kingwood',
    'Z. Do Not Use',
    'Home Chef (Internal Employees)',
    'Coupang Internal',
    'UMT - Internal',
    'SanMar-Internal',
    'Welcome to the Tarsanet Internal Career Center!',
    'Vital Farms - Current Crew Members',
    'Referral Board',
    'MDB General Referrals',
    'Dutchie (Referral Application)',
    'GiveDirectly [Private]',
    'Private Job Board',
    'Z. Do Not Use',
    'Levo API Test',
  ])('%s', (name) => expect(notPublic(name)).toBe(true));
  it.each([
    'Internal Medicine Associates',
    'Boston Internal Medicine',
    'Institute of Internal Auditors',
    'Private Health Management',
    'Audax Private Equity',
    'Referral MD',
    'UMB Staff',
    'Test Incorporated Limited',
    'Current Advisors',
    'Demo Hospital Group',
    'SanMar - External',
    'Rubrik Job Board',
  ])('%s is a real employer', (name) => expect(notPublic(name)).toBe(false));
  it('reads the address too', () => {
    expect(notPublic('Jealsa', 'jealsa-demo')).toBe(true);
    expect(notPublic('Coupang', 'coupanginternal')).toBe(true);
    expect(notPublic('Careers', 'referralsuseonly')).toBe(true);
    expect(notPublic('Private', 'privatejobs')).toBe(true);
    expect(notPublic('Referral Solutions Group', 'referralsolutions')).toBe(false);
    expect(notPublic('Democracy Works', 'democracyworks')).toBe(false);
  });
});

it('an employer spelled two ways on its boards has one name', () => {
  const job = (company: string, n: number) => Array.from({ length: n }, (_, i) => ({ company, board: `jazzhr:b${i}`, description: '' }));
  const names = (...l: ReturnType<typeof job>[]) => [...new Set(nameCompanies(l.flat()).map((j) => j.company))];
  expect(names(job('Jars Cannabis', 2), job('JARS Cannabis', 3))).toEqual(['JARS Cannabis']);
  expect(names(job('Care Advantage Inc.', 1), job('Care Advantage Inc', 4))).toEqual(['Care Advantage Inc']);
  expect(names(job('Via', 2), job('VIA', 3))).toEqual(['Via', 'VIA']);
  expect(names(job('Hill Group', 2), job('The Hill Group', 3))).toEqual(['Hill Group', 'The Hill Group']);
});

it('a board named for a town or a page gets the employer its postings name', () => {
  expect(tidyCompany('Dyersburg, TN', 'dyersburg')).toBe('Newly Weds Foods');
  expect(tidyCompany('Dyersburg, TN', 'cityofdyersburg')).toBe('Dyersburg, TN');
  expect(tidyCompany('Deaa6ad2 D184 436b B69e 17f761da1d94', 'deaa6ad2-d184-436b-b69e-17f761da1d94')).toBe('Spring Health');
  expect(tidyCompany('Candidate Experience Site - Campus', 'hdpc.fa.us2')).toBe('Goldman Sachs');
  expect(tidyCompany('RSC', 'fa-etjg-saasfaprod1.fa.ocs')).toBe("Chili's & Maggiano's");
  expect(tidyCompany('RSC', 'rscstaffing')).toBe('RSC');
  expect(tidyCompany('Join the FOLX Team!')).toBe('FOLX');
  expect(tidyCompany('Join The Team')).toBe('Join The Team');
  expect(tidyCompany('149824 Golden Pond')).toBe('Golden Pond');
  expect(tidyCompany('1010 Data')).toBe('1010 Data');
});

describe('names as the employer writes them', () => {
  const three = (text: string) => [text, text, text];
  it.each([
    ['Mapei', 'MAPEI', 'MAPEI is hiring in Dalton.'],
    ['SHANER', 'Shaner', 'Shaner runs hotels.'],
    ['City Of Atlanta', 'City of Atlanta', 'The City of Atlanta is hiring.'],
    ['Cotton on', 'Cotton On', 'Cotton On is a clothing store.'],
  ])('%s > %s', (came, own, text) => expect(asWritten(came, three(text))).toBe(own));

  it.each([
    ['Sonarsource', 'Apply at sonarsource today, sonarsource is hiring.'], // its web address
    ['Tamarind', 'ABOUT TAMARIND\nWe grow fruit.'], // a heading
    ['Cogent Security', 'COGENT SECURITY is hiring.'],
    ['Best in Boating', 'Best In Boating is a group of dealers.'],
    ['Whoop', 'Whoop is a band. At WHOOP we train.'], // both ways
    ['Oak Diner', 'We serve lunch.'],
    ['SESLOC Credit Union', 'SESLOC Credit union is local.'],
    ['HomeBuys, Inc.', 'HomeBuys, INC. is hiring.'],
  ])('leaves %s', (came, text) => expect(asWritten(came, three(text))).toBe(came));

  it('once or twice is too little to go by', () => expect(asWritten('Mapei', ['MAPEI is hiring.', 'Join us.'])).toBe('Mapei'));

  it('turns a web address into the name, unless that is the name', () => {
    expect(nameOfAddress('Willowhealth.com', three('At Willow Health we listen. Willow Health is growing.'))).toBe('Willow Health');
    expect(nameOfAddress('Kraken.com', three('Kraken is a marketplace. Read www.kraken.com'))).toBe('Kraken');
    expect(nameOfAddress('Monday.com', three('At monday.com we build. monday.com is growing.'))).toBeNull();
    expect(nameOfAddress('Blockchain.com', three('Blockchain.com is a wallet. We build on the blockchain, a blockchain. Blockchain skills help.'))).toBeNull();
    expect(nameOfAddress('Oak Diner', three('Oak Diner is open.'))).toBeNull();
  });

  it('two letters printed as one are two letters', () => expect(tidyCompany('Play\ufb02y Sports')).toBe('Playfly Sports'));
});

describe('a board named for its page, not its employer', () => {
  it.each([
    ['Open Positions at Start Early', '', 'Start Early'],
    ['Ray Graham Association Current Openings', '', 'Ray Graham Association'],
    ['Vermont Law and Graduate School - Staff Openings', '', 'Vermont Law and Graduate School'],
    ['HMC Hospitality Group (all postings)', '', 'HMC Hospitality Group'],
    ['3 Day Blinds (Sales Support)', '', '3 Day Blinds'], ['Omnicell (temp)', '', 'Omnicell'], ['The Helper Bees Inc (Assessor Roles)', '', 'The Helper Bees Inc'], ['Friendly Chevrolet (TX)', '', 'Friendly Chevrolet'], ['Kids in Need of Defense (KIND)', '', 'Kids in Need of Defense (KIND)'],
    ['All JOB Postings', 'ff517f63-c379-48fb-acc8-8d66e8d5b076', 'Louisiana Cat'],
    ['Become A Part of our Team!!', 'd6628b21-949b-4400-a3d0-c9082bbf3eb1', 'The Only Facial'],
    ['Glimp Se', 'glimp-se', 'Glimpse'],
    // Only the page's words, and no address that says more.
    ['Current Open Positions', '', 'Employer not named'],
    ['Join Us', 'e4bef5c3-e180-4405-9043-5a04b2fba3ef', 'Employer not named'],
    ['Center for Employment Opportunities', '', 'Center for Employment Opportunities'],
    ['Career Team', '', 'Career Team'],
  ])('%s (%s) is %s', (raw, slug, name) => expect(tidyCompany(raw, slug)).toBe(name));
});

it.each([
  ['Lakeside Lube LLC dba quick lube southeast', 'Quick Lube Southeast'],
  ['Acme Holdings Inc (dba Ergoworks)', 'Ergoworks'],
  ['DBA Construction, Inc.', 'DBA Construction, Inc.'],
  ['Big Horn Tire Inc - All Locations', 'Big Horn Tire Inc'],
  ['Opal Corporate Office', 'Opal'],
  ['27th Street Corporate Office', '27th Street Corporate Office'],
  ['The CJ Group (Formerly Cornwell Jackson)', 'The CJ Group'],
  ['The Lakeside Road Home Office', 'The Lakeside Road'],
  ['Lakeside Senior Care - Home Office', 'Lakeside Senior Care'],
  ['Lakeside Auto Group Headquarters', 'Lakeside Auto Group'],
  ['Lakeside Mechanical Join Us!', 'Lakeside Mechanical'],
  ['Lakeside Strategies Professional Opportunities', 'Lakeside Strategies'],
  ['Neurons Lab.com', 'Neurons Lab'],
  ['Mythic Ai.com', 'Mythic AI'],
  ['Checkout.com', 'Checkout.com'],
  ['The Vanilla Bean CafÃ©', 'The Vanilla Bean Café'],
  ['Café Rio', 'Café Rio'],
  ['All Locations', 'Employer not named'],
  ['2303 Lakeside Station Boulevard', 'Employer not named'],
  ['ALL POSTINGS - please post to YR or Seasonal page', 'Employer not named'],
  ['Full-Time Year-Round Positions', 'Employer not named'],
])('the name people know: %s is %s', (raw, name) => expect(tidyCompany(raw)).toBe(name));

describe('a board with no name, only a number', () => {
  it('goes by the name its posting gives under "About Us"', () => {
    expect(nameInAbout('Travel: none.\n\nAbout Us\n\nAt Harbor Computer Solutions (HCS), our mission is to help.')).toBe('Harbor Computer Solutions');
    expect(nameInAbout('About Us At The Oak 45 Group, our mission is to advance.')).toBe('The Oak 45 Group');
    const posting = (description: string) => ({ company: 'All Jobs', board: 'paylocity:1b2c3d4e-0000-1111-2222-333344445555', description });
    expect(nameCompanies([posting('About Us At The Oak 45 Group, our mission is to advance.'), posting('A busy kitchen.')]).map((j) => j.company)).toEqual(['The Oak 45 Group', 'Employer not named']);
  });
  it('and by nothing else', () => {
    for (const text of ['About Us: At our core, we care.', 'About Us At Pentagon sites you will help.', 'At Acme, our mission']) expect(nameInAbout(text)).toBeNull();
  });
});
