import fs from 'fs';
import os from 'os';
import path from 'path';
import { Config } from '@oclif/core';
import SkillsSync from '../commands/skills/sync';
import { dueNotices, noticesAllowed } from './notices';
import { loadBundledSkills, type LoadedRemoteSkills } from './remote-skills';
import { readSkill } from './skill-stamp';

jest.mock('./remote-skills', () => ({ loadBundledSkills: jest.fn() }));
jest.mock('./telemetry', () => ({ captureTelemetryInBackground: jest.fn() }));

const NAME = 'limrun-xcode';
const DAY = 24 * 60 * 60 * 1000;

/** Writes a skill the way limrun-inc/skills releases it, or without a stamp as before. */
function writeSkill(dir: string, body: string, version?: number): void {
  fs.mkdirSync(path.join(dir, 'references'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'references', 'a.md'), `about ${body}\n`);
  const skillMd = (stamp: string) => `---\nname: ${NAME}\ndescription: Build.\n${stamp}---\n\n${body}\n`;
  fs.writeFileSync(path.join(dir, 'SKILL.md'), skillMd(''));
  if (version === undefined) return;
  const { digest } = readSkill(dir);
  fs.writeFileSync(
    path.join(dir, 'SKILL.md'),
    skillMd(`metadata:\n  version: "${version}"\n  digest: "${digest}"\n`),
  );
}

describe('installed Limrun skills', () => {
  let root: string;
  let project: string;
  let installed: string;
  let config: Config;
  const originalCwd = process.cwd();

  beforeAll(async () => {
    config = await Config.load({ root: path.resolve(__dirname, '../..') });
  });

  beforeEach(() => {
    delete process.env['XDG_STATE_HOME'];
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lim-installed-skills-')));
    project = path.join(root, 'project');
    installed = path.join(project, '.claude', 'skills', NAME);
    fs.mkdirSync(path.join(project, '.git'), { recursive: true });
    const sourceDir = path.join(root, 'bundled', NAME);
    writeSkill(sourceDir, 'version three', 3);
    jest.spyOn(os, 'homedir').mockReturnValue(path.join(root, 'home'));
    jest.mocked(loadBundledSkills).mockReturnValue({
      skills: [{ name: NAME, description: 'Build.', defaultSelected: true, sourceDir }],
    } as LoadedRemoteSkills);
    process.chdir(project);
  });

  afterEach(() => {
    process.chdir(originalCwd);
    jest.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
  });

  async function sync(...args: string[]): Promise<string[]> {
    const command = new SkillsSync([...args, '--json'], config);
    const log = jest.spyOn(command, 'log').mockImplementation(() => {});
    await command.run();
    const output = JSON.parse(log.mock.calls[0]![0]!) as { results: Array<{ status: string }> };
    return output.results.map(({ status }) => status);
  }
  const text = () => fs.readFileSync(path.join(installed, 'SKILL.md'), 'utf8');
  const notices = (now: number, options: { version?: string; fetcher?: typeof fetch } = {}) =>
    dueNotices({
      version: '0.90.0',
      installRoot: '/usr/lib/node_modules/lim',
      now,
      fetcher: jest.fn().mockRejectedValue(new Error('offline')),
      ...options,
    });

  it('updates an old copy, from a subfolder too, and then leaves it', async () => {
    writeSkill(installed, 'version two', 2);
    fs.mkdirSync(path.join(project, 'app'));
    process.chdir(path.join(project, 'app'));
    expect(await sync()).toEqual(['updated']);
    expect(text()).toContain('version three');
    expect(await sync()).toEqual(['unchanged']);
  });

  it('stamps a copy from before skills had versions, so that a later edit is kept', async () => {
    writeSkill(installed, 'version three');
    expect(await sync()).toEqual(['updated']);
    fs.appendFileSync(path.join(installed, 'references', 'a.md'), 'my own note\n');
    expect(await sync()).toEqual(['edited']);
  });

  it('does not take a file that the system added for an edit', async () => {
    writeSkill(installed, 'version two', 2);
    fs.writeFileSync(path.join(installed, '.DS_Store'), 'finder');
    expect(await sync()).toEqual(['updated']);
  });

  it('does not follow a link out of the project', async () => {
    const outside = path.join(root, 'outside', NAME);
    writeSkill(outside, 'mine');
    fs.mkdirSync(path.dirname(installed), { recursive: true });
    fs.symlinkSync(outside, installed, 'junction');
    expect(await sync()).toEqual([]);
    expect(fs.readFileSync(path.join(outside, 'SKILL.md'), 'utf8')).toContain('mine');
  });

  it('takes the skills of the home folder for global ones when HOME is a link', async () => {
    const home = path.join(root, 'home');
    fs.symlinkSync(project, home, 'junction');
    writeSkill(installed, 'version two', 2);
    // Only the global lock file counts there.
    fs.mkdirSync(path.join(project, '.agents'));
    fs.writeFileSync(
      path.join(project, '.agents', '.skill-lock.json'),
      JSON.stringify({ skills: { [NAME]: { source: 'limrun-inc/skills' } } }),
    );
    expect(await sync()).toEqual(['npx']);
  });

  it('keeps an edited skill unless forced', async () => {
    writeSkill(installed, 'version two', 2);
    fs.appendFileSync(path.join(installed, 'references', 'a.md'), 'my own note\n');
    expect(await sync()).toEqual(['edited']);
    expect(text()).toContain('version two');
    expect(await notices(10 * DAY)).toEqual([]);
    expect(await sync('--force')).toEqual(['updated']);
  });

  it('keeps a skill that a newer lim installed', async () => {
    writeSkill(installed, 'version four', 4);
    expect(await sync('--force')).toEqual(['newer']);
    expect(await notices(10 * DAY)).toEqual([]);
  });

  it('leaves skills that npx skills installed to npx skills', async () => {
    writeSkill(installed, 'version two', 2);
    fs.writeFileSync(
      path.join(project, 'skills-lock.json'),
      JSON.stringify({ version: 2, skills: { [NAME]: { source: 'limrun-inc/skills' } } }),
    );
    expect(await sync('--force')).toEqual(['npx']);
    expect(await notices(10 * DAY)).toEqual([
      'Limrun skills are out of date: limrun-xcode. Run: npx skills update',
    ]);
  });

  it('updates a linked skill once and keeps the link', async () => {
    const shared = path.join(project, '.agents', 'skills', NAME);
    writeSkill(shared, 'version two', 2);
    fs.mkdirSync(path.dirname(installed), { recursive: true });
    fs.symlinkSync(shared, installed, 'junction');
    expect(await sync()).toEqual(['updated']);
    expect(fs.lstatSync(installed).isSymbolicLink()).toBe(true);
    expect(text()).toContain('version three');
  });

  it('treats a checkout with CRLF line endings as the same skill', async () => {
    writeSkill(installed, 'version three', 3);
    for (const file of ['SKILL.md', 'references/a.md']) {
      const full = path.join(installed, file);
      fs.writeFileSync(full, fs.readFileSync(full, 'utf8').replace(/\n/g, '\r\n'));
    }
    expect(await sync()).toEqual(['unchanged']);
  });

  it('names outdated skills once a day', async () => {
    writeSkill(installed, 'version two', 2);
    const notice = 'Limrun skills are out of date: limrun-xcode. Run: lim skills sync';
    expect(await notices(10 * DAY)).toEqual([notice]);
    expect(await notices(10 * DAY + 1)).toEqual([]);
    process.chdir(path.join(project, '.claude'));
    expect(await notices(10 * DAY + 2)).toEqual([]);
    expect(await notices(11 * DAY)).toEqual([notice]);
  });

  it('checks again as soon as lim is updated', async () => {
    expect(await notices(10 * DAY)).toEqual([]);
    writeSkill(installed, 'version two', 2);
    expect(await notices(10 * DAY + 1)).toEqual([]);
    expect(await notices(10 * DAY + 2, { version: '0.91.0' })).toHaveLength(1);
  });

  it('announces a newer lim with its latest feature once a week, and asks npm once a day', async () => {
    const fetcher = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        version: '0.92.1',
        whatsNew: { version: '0.92.0', text: 'faster builds' },
      }),
    });
    const notice =
      'lim 0.92.1 is out, and this is 0.90.0. New: faster builds. Run: npm install -g lim@latest';
    expect(await notices(10 * DAY, { fetcher })).toEqual([notice]);
    expect(await notices(10 * DAY + 1, { fetcher })).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await notices(16 * DAY, { fetcher })).toEqual([]);
    expect(await notices(17 * DAY, { fetcher })).toEqual([notice]);
  });

  it('drops news that is not one plain line, or that this lim already has', async () => {
    const news = [
      { version: '0.92.0', text: 'fine\n\u001b[31mnot fine' },
      { version: '0.89.0', text: 'old' },
      null,
    ];
    for (const [i, whatsNew] of news.entries()) {
      const fetcher = jest
        .fn()
        .mockResolvedValue({ ok: true, json: async () => ({ version: '0.92.1', whatsNew }) });
      expect(await notices((i + 1) * 10 * DAY, { fetcher })).toEqual([
        'lim 0.92.1 is out, and this is 0.90.0. Run: npm install -g lim@latest',
      ]);
    }
  });

  it('asks npm once a day even when the lock file of npx skills is damaged', async () => {
    writeSkill(installed, 'version two', 2);
    fs.writeFileSync(path.join(project, 'skills-lock.json'), '<<<<<<< HEAD');
    const fetcher = jest.fn().mockRejectedValue(new Error('offline'));
    await expect(notices(10 * DAY, { fetcher })).rejects.toThrow('skills-lock.json is not valid JSON');
    expect(await notices(10 * DAY + 1, { fetcher })).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('does not ask npm again for a day after a failed check', async () => {
    const fetcher = jest.fn().mockRejectedValue(new Error('offline'));
    expect(await notices(10 * DAY, { fetcher })).toEqual([]);
    expect(await notices(10 * DAY + 1, { fetcher })).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('shows nothing when it cannot remember that it did', async () => {
    writeSkill(installed, 'version two', 2);
    fs.writeFileSync(path.join(root, 'home'), 'not a folder');
    await expect(notices(10 * DAY)).rejects.toThrow();
  });
});

describe('noticesAllowed', () => {
  it.each([
    ['ios:list', [], {}, true],
    ['ios:list', ['--json'], {}, false],
    ['ios:list', ['--quiet'], {}, false],
    ['xcode:run', ['--', 'tool', '--json'], {}, true],
    ['ios:list', [], { CI: 'true' }, false],
    ['ios:list', [], { LIM_NOTICES: 'false' }, false],
    ['skills:sync', [], {}, false],
    ['bazel:credentials:get', [], {}, false],
    ['ios:tunnel', ['--serve'], {}, false],
    ['--version', [], {}, false],
    [undefined, [], {}, false],
  ])('%s %j %j: %s', (id, argv, env, allowed) => {
    expect(noticesAllowed(id, argv, env)).toBe(allowed);
  });
});
