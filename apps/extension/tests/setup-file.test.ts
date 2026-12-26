import { describe, expect, it } from 'vitest';
import { getOwnResume, saveOwnResume } from '../src/own-resume.ts';
import { getSetup, saveSetup } from '../src/profile.ts';
import { loadSetupFile, setupFile } from '../src/setup-file.ts';
import { KEYS, memoryKV } from '../src/store.ts';
import { nurseSetup } from './helpers.ts';

const at = '2026-12-20T00:00:00.000Z';
const kept = (label: string, value: string) => ({ label, value, at });

async function saved() {
  const kv = memoryKV();
  await saveSetup(kv, await nurseSetup());
  await kv.set(KEYS.remembered, { 'do you own a car': kept('Do you own a car?', 'Yes') });
  await saveOwnResume(kv, { name: 'maria.pdf', base64: 'JVBERi0x' });
  return kv;
}

describe('the Fill setup as a file', () => {
  it('comes back the same on another computer', async () => {
    const [here, there] = [await saved(), memoryKV()];
    expect(await loadSetupFile(there, await setupFile(here))).toEqual({ name: (await getSetup(here))!.contact.firstName, answers: 1 });
    expect(await getSetup(there)).toEqual(await getSetup(here));
    expect(await getOwnResume(there)).toEqual({ name: 'maria.pdf', base64: 'JVBERi0x' });
    expect(Object.keys((await there.get<object>(KEYS.remembered))!)).toEqual(['do you own a car']);
  });

  it('changes nothing when the file is wrong', async () => {
    const kv = await saved();
    const before = structuredClone(kv.data);
    const good = JSON.parse(await setupFile(kv));
    for (const [bad, why] of [
      ['not json', /isn’t a Fill setup file/],
      ['null', /isn’t a Fill setup file/],
      [JSON.stringify({ app: 'applypilot', v: 1 }), /isn’t a Fill setup file/],
      [JSON.stringify({ ...good, setup: { ...good.setup, contact: { ...good.setup.contact, email: 'nope' } } }), /mistake: contact\.email/],
      [JSON.stringify({ app: 'applypilot-fill' }), /mistake/],
    ] as const)
      await expect(loadSetupFile(kv, bad)).rejects.toThrow(why);
    expect(kv.data).toEqual(before);
  });

  it('takes no private answer, and drops the old resume file when the new setup has none', async () => {
    const kv = await saved();
    const { ownResume: _, ...file } = JSON.parse(await setupFile(kv));
    file.remembered = [kept('Social Security number', '123-45-6789'), kept('Pay you want', '50000'), kept('How many words a minute do you type?', '80'), 7, { label: 'No value' }];
    await loadSetupFile(kv, JSON.stringify(file));
    expect(Object.values((await kv.get<Record<string, { value: string }>>(KEYS.remembered))!).map((r) => r.value).sort()).toEqual(['80', 'Yes']);
    expect(await getOwnResume(kv)).toBeNull();
  });
});
