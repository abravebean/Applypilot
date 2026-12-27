import { expect, it } from 'vitest';
import { downHosts, onDownHost } from '../src/down-hosts.ts';

it('thousands of employers with an address of their own on one offline system are written once', () => {
  const down = downHosts([...Array.from({ length: 3000 }, (_, i) => `https://co${i}.isolvedhire.com/jobs/${i}`), 'https://jobs.gem.com/acme/1', 'https://jobs.gem.com/beta/2', 'not an address']);
  expect(down).toEqual(['.isolvedhire.com', 'jobs.gem.com']);
  expect(onDownHost('co7.isolvedhire.com', down)).toBe(true);
  expect(onDownHost('jobs.gem.com', down)).toBe(true);
  expect(onDownHost('jobs.lever.co', down)).toBe(false);
  expect(onDownHost('', down)).toBe(false);
});
