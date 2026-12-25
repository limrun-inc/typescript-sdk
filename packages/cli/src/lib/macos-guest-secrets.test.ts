import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { macosGuestAgent, readMacosGuestSecret } from './macos-guest-secrets';

let dir: string;
const savedKey = process.env['LIM_API_KEY'];

/** An agent that answers like limacvm-agent read-secret, recording its arguments. */
function agent(script: string): string {
  const path = join(dir, 'limacvm-agent');
  writeFileSync(path, `#!/bin/sh\nprintf '%s\\n' "$@" > "${dir}/args"\n${script}\n`);
  chmodSync(path, 0o755);
  return path;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lim-guest-secret-'));
  delete process.env['LIM_API_KEY'];
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  if (savedKey === undefined) delete process.env['LIM_API_KEY'];
  else process.env['LIM_API_KEY'] = savedKey;
});

test('an explicit API key reads as the user, not the instance', () => {
  const path = agent('exit 0');
  expect(macosGuestAgent(undefined, path)).toBe(path);
  expect(macosGuestAgent('lim_key', path)).toBeUndefined();
  process.env['LIM_API_KEY'] = 'lim_key';
  expect(macosGuestAgent(undefined, path)).toBeUndefined();
  expect(macosGuestAgent(undefined, join(dir, 'missing'))).toBeUndefined();
});

test('returns the exact bytes the agent prints for the target', async () => {
  const path = agent(String.raw`printf '\000\377\n'`);
  expect(await readMacosGuestSecret(path, 'name/npm/token')).toEqual(Buffer.from([0, 255, 10]));
  expect(readFileSync(join(dir, 'args'), 'utf8')).toBe('read-secret\nname/npm/token\n');
});

test("reports the instance's refusal without the agent's prefix", async () => {
  const path = agent(`echo "limrun: the instance's role does not allow reading this secret" >&2; exit 1`);
  await expect(readMacosGuestSecret(path, 'name/npm/token')).rejects.toThrow(
    "Failed to read secret: the instance's role does not allow reading this secret",
  );
});

test('points to --api-key when the instance cannot read secrets', async () => {
  const path = agent('exit 3');
  await expect(readMacosGuestSecret(path, 'name/npm/token')).rejects.toThrow('--api-key');
});

test('refuses a value larger than a secret can hold', async () => {
  const path = agent('head -c 65537 /dev/zero');
  await expect(readMacosGuestSecret(path, 'name/npm/token')).rejects.toThrow('64 KiB');
});

test('fails a read the agent never answers', async () => {
  const path = agent('exec sleep 10');
  await expect(readMacosGuestSecret(path, 'name/npm/token', 200)).rejects.toThrow('did not answer');
});

test('a descendant holding the pipe cannot extend the deadline', async () => {
  const path = agent('sleep 4 & exit 0');
  await expect(readMacosGuestSecret(path, 'name/npm/token', 200)).rejects.toThrow('did not answer');
}, 2000);

test('a process ignoring termination cannot delay an oversized read', async () => {
  const path = agent("trap '' TERM; head -c 65537 /dev/zero; exec sleep 4");
  await expect(readMacosGuestSecret(path, 'name/npm/token')).rejects.toThrow('64 KiB');
}, 2000);
