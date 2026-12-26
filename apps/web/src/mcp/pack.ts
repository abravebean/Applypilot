/**
 * Makes the add-on's two files for the site: `applypilot.mcpb`, which Claude's desktop app installs with a double-click
 * (a zip of a manifest, an icon and one script), and the script alone for other apps that speak MCP.
 */
import { join } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { build } from 'esbuild';
import { FIELD_LABELS } from '../shared.ts';
import { VERSION } from './server.ts';

/** A zip archive. No dates, so that the same files give the same archive. */
export function zip(files: ReadonlyArray<readonly [name: string, data: Buffer]>): Buffer {
  const parts: Buffer[] = [];
  const index: Buffer[] = [];
  let at = 0;
  for (const [name, data] of files) {
    const packed = deflateRawSync(data, { level: 9 });
    const file = Buffer.from(name);
    // Shared by the file's own header and its line in the index: version 2.0, UTF-8 names, deflate, Jan 1 1980.
    const about = Buffer.alloc(26);
    about.writeUInt16LE(20, 0);
    about.writeUInt16LE(0x0800, 2);
    about.writeUInt16LE(8, 4);
    about.writeUInt16LE(0x21, 8);
    about.writeUInt32LE(crc32(data), 10);
    about.writeUInt32LE(packed.length, 14);
    about.writeUInt32LE(data.length, 18);
    about.writeUInt16LE(file.length, 22);
    const line = Buffer.alloc(14);
    line.writeUInt32LE((0o100644 << 16) >>> 0, 6);
    line.writeUInt32LE(at, 10);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), about, file, packed);
    index.push(Buffer.from('PK\x01\x02\x14\x03', 'latin1'), about, line, file);
    at += 4 + about.length + file.length + packed.length;
  }
  const list = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, list, end]);
}

export const manifest = (site: string, name: string) => ({
  manifest_version: '0.3',
  name: 'applypilot',
  display_name: name,
  version: VERSION,
  description: 'Search open jobs from companies’ own job boards, and read any posting in full.',
  long_description: `Ask Claude for jobs in plain words: “entry level jobs in Dallas that list pay”. It searches ${name}’s list of open US and remote jobs in ${Object.keys(FIELD_LABELS).length} kinds of work, reads the postings you like, and gives you the company’s own link.\n\nThe search runs on your computer. ${name} never sees your resume or what you look for. It can’t apply for you.`,
  author: { name, url: site },
  homepage: site,
  documentation: `${site}claude/`,
  support: `${site}feedback/`,
  icon: 'icon.png',
  server: { type: 'node', entry_point: 'server/index.mjs', mcp_config: { command: 'node', args: ['${__dirname}/server/index.mjs'], env: {} } },
  tools: [
    { name: 'search_jobs', description: 'Search open US and remote jobs' },
    { name: 'get_job', description: 'Read one posting in full' },
  ],
  keywords: ['jobs', 'job search', 'careers', 'resume'],
  privacy_policies: [`${site}privacy/#claude`],
  compatibility: { platforms: ['darwin', 'win32', 'linux'], runtimes: { node: '>=20' } },
});

/** `site` is the site's address, ending in a slash. */
export async function packAddOn(site: string, name: string, icon: Buffer): Promise<{ bundle: Buffer; script: Buffer }> {
  const made = await build({
    entryPoints: [join(import.meta.dirname, 'main.ts')],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    minify: true,
    legalComments: 'none',
    logLevel: 'warning',
    define: { __SITE__: JSON.stringify(site) },
    banner: { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" },
  });
  const script = Buffer.from(made.outputFiles[0]!.contents);
  const bundle = zip([
    ['manifest.json', Buffer.from(JSON.stringify(manifest(site, name), null, 2))],
    ['icon.png', icon],
    ['server/index.mjs', script],
  ]);
  return { bundle, script };
}
