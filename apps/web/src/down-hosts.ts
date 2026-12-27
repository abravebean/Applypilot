/**
 * The addresses of job systems that are offline, for My jobs. Some systems give each of their thousands of employers an
 * address of its own ("acme.isolvedhire.com"): those are written once, as ".isolvedhire.com".
 */
const MANY = 20;
const parent = (host: string): string => `.${host.split('.').slice(-2).join('.')}`;

export function downHosts(urls: Iterable<string>): string[] {
  const hosts = new Set<string>();
  for (const u of urls) hosts.add(URL.parse(u)?.host ?? '');
  hosts.delete('');
  const under = new Map<string, number>();
  for (const h of hosts) under.set(parent(h), (under.get(parent(h)) ?? 0) + 1);
  return [...new Set([...hosts].map((h) => (under.get(parent(h))! > MANY ? parent(h) : h)))];
}

export const onDownHost = (host: string, down: readonly string[]): boolean => down.some((d) => (d.startsWith('.') ? host.endsWith(d) : host === d));
