import { describe, expect, it } from 'vitest';
import { blocksFor, CC_SYSTEMS, missingCcSystems, seedsFromCdx, urlFromKey } from '../src/commoncrawl.ts';

const idx = [
  'co,example)/a 20261201000000\tcdx-00001.gz\t0\t100\t1',
  'co,lever,jobs)/acme/1 20261201000000\tcdx-00001.gz\t100\t100\t2',
  'com,ashbyhq,jobs)/zeta 20261201000000\tcdx-00002.gz\t0\t100\t3',
  'com,news)/x 20261201000000\tcdx-00002.gz\t100\t100\t4',
  'io,greenhouse,job-boards)/acme 20261201000000\tcdx-00003.gz\t0\t100\t5',
  'io,zz)/x 20261201000000\tcdx-00003.gz\t100\t100\t6',
].join('\n');

describe('Common Crawl boards', () => {
  it('reads only the index blocks that can hold a job system’s addresses', () => {
    // The block before a prefix can hold its first keys; a block that starts and ends outside every prefix is skipped.
    expect(blocksFor(idx, ['co,lever,'])).toEqual([
      { file: 'cdx-00001.gz', offset: 0, length: 100 },
      { file: 'cdx-00001.gz', offset: 100, length: 100 },
    ]);
    expect(blocksFor(idx, ['io,greenhouse,']).map((b) => b.offset)).toEqual([100, 0]);
    // "com,workable," sorts after "com,news)", so only the block that starts there can hold it.
    expect(blocksFor(idx, ['com,workable,'])).toEqual([{ file: 'cdx-00002.gz', offset: 100, length: 100 }]);
  });

  it('turns index keys back into addresses, leaving out files like robots.txt', () => {
    expect(urlFromKey('io,greenhouse,job-boards)/acme/jobs/1 20261201')).toBe('https://job-boards.greenhouse.io/acme/jobs/1');
    expect(urlFromKey('com,recruitee,northwind:443)/o/analyst 20261201')).toBe('https://northwind.recruitee.com/o/analyst');
    expect(urlFromKey('co,lever,jobs)/robots.txt 20261201')).toBeNull();
    expect(urlFromKey('garbage')).toBeNull();
  });

  it('finds boards on the job systems the crawler reads, and nothing else', () => {
    const text = [
      'io,greenhouse,job-boards)/acme/jobs/1 20261201 {}',
      'io,greenhouse,boards)/embed/job_app?for=globex 20261201 {}',
      'co,lever,jobs)/initech/abc 20261201 {}',
      'com,ashbyhq,jobs)/hooli 20261201 {}',
      'com,workable,apply)/umbrella/j/ab12 20261201 {}',
      'com,recruitee,northwind)/o/analyst 20261201 {}',
      'com,recruitee,www)/pricing 20261201 {}',
      'com,bamboohr,acme)/careers/12 20261201 {}',
      'com,bamboohr,www)/pricing 20261201 {}',
      'hr,breezy,acme)/p/ab12-qa 20261201 {}',
      'hr,breezy,www)/pricing 20261201 {}',
      'de,personio,jobs,northwind)/job/101 20261201 {}',
      'com,personio,jobs,hooli)/ 20261201 {}',
      'com,gem,jobs)/arc/am9ic 20261201 {}',
      'com,gem,api)/job_board/v0/arc 20261201 {}',
      'com,teamtailor,northwind)/jobs/1-qa 20261201 {}',
      'com,teamtailor,www)/pricing 20261201 {}',
      'com,applytojob,spruce)/apply/Zz9/Dev 20261201 {}',
      'co,lever,jobs)/robots.txt 20261201 {}',
      'com,example)/jobs.lever.co/notaboard 20261201 {}',
    ].join('\n');
    expect(seedsFromCdx(text)).toEqual([
      { ats: 'greenhouse', slug: 'acme' },
      { ats: 'greenhouse', slug: 'globex' },
      { ats: 'lever', slug: 'initech' },
      { ats: 'ashby', slug: 'hooli' },
      { ats: 'workable', slug: 'umbrella' },
      { ats: 'recruitee', slug: 'northwind' },
      { ats: 'bamboohr', slug: 'acme' },
      { ats: 'breezy', slug: 'acme' },
      { ats: 'personio', slug: 'northwind', host: 'northwind.jobs.personio.de' },
      { ats: 'personio', slug: 'hooli', host: 'hooli.jobs.personio.com' },
      { ats: 'gem', slug: 'arc' },
      { ats: 'teamtailor', slug: 'northwind' },
      { ats: 'jazzhr', slug: 'spruce' },
    ]);
  });
});

describe('Common Crawl backfill plan', () => {
  const have = (...ats: string[]) => ats.map((a) => ({ ats: a, slug: 'acme' }) as never);
  it('names the Common Crawl systems that have no boards yet', () => {
    const missing = missingCcSystems(have('greenhouse', 'lever', 'ashby', 'workable', 'recruitee', 'bamboohr'), []);
    expect(missing).toEqual(['breezy', 'personio', 'gem', 'teamtailor', 'jazzhr', 'paylocity', 'oracle', 'isolved', 'applitrack']);
  });
  it('asks for nothing when every system has boards', () => {
    expect(missingCcSystems(have(...CC_SYSTEMS), [])).toEqual([]);
  });
  it('does not retry a system a past backfill already looked for', () => {
    expect(missingCcSystems(have('greenhouse'), CC_SYSTEMS.filter((s) => s !== 'personio'))).toEqual(['personio']);
  });
});
