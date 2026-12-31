import fs from 'fs';
import os from 'os';
import path from 'path';
import { Config } from '@oclif/core';
import SkillsInstall from './install';
import { loadBundledSkills, loadRemoteSkills, type LoadedRemoteSkills } from '../../lib/remote-skills';

jest.mock('../../lib/remote-skills', () => ({
  loadBundledSkills: jest.fn(),
  loadRemoteSkills: jest.fn(),
}));
jest.mock('../../lib/telemetry', () => ({
  captureTelemetryInBackground: jest.fn(),
  telemetryErrorCategory: jest.fn(),
}));

describe('skills install --ref', () => {
  let rootDir: string;
  let originalCwd: string;
  let source: Required<LoadedRemoteSkills>;
  let config: Config;

  beforeAll(async () => {
    config = await Config.load({ root: path.resolve(__dirname, '../../..') });
  });

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-skills-install-'));
    originalCwd = process.cwd();
    process.chdir(rootDir);
    const sourceDir = path.join(rootDir, 'source', 'limrun-xcode');
    fs.mkdirSync(sourceDir, { recursive: true });
    fs.writeFileSync(path.join(sourceDir, 'SKILL.md'), '# Pinned skill\n');
    source = {
      owner: 'limrun-inc',
      repo: 'skills',
      ref: 'refs/tags/v0.1.17',
      commit: 'a'.repeat(40),
      rootDir,
      skillsRoot: path.dirname(sourceDir),
      skills: [{ name: 'limrun-xcode', description: 'Build apps.', defaultSelected: true, sourceDir }],
      cleanup: jest.fn(),
    };
    jest.mocked(loadRemoteSkills).mockResolvedValue(source);
    jest.mocked(loadBundledSkills).mockReturnValue(source);
  });

  afterEach(() => {
    process.chdir(originalCwd);
    fs.rmSync(rootDir, { recursive: true, force: true });
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  test.each([
    [[], undefined],
    [['--ref', '0.1.17'], { ref: '0.1.17' }],
    [['--ref', 'v0.1.17'], { ref: 'v0.1.17' }],
    [['--ref', 'a'.repeat(40)], { ref: 'a'.repeat(40) }],
  ])('installs the selected source for %j and reports its commit in JSON', async (args, options) => {
    const command = new SkillsInstall([...args, '--agents', 'claude', '--json'], config);
    const log = jest.spyOn(command, 'log').mockImplementation(() => {});
    await command.run();
    if (options) expect(loadRemoteSkills).toHaveBeenCalledWith(options);
    else expect(loadRemoteSkills).not.toHaveBeenCalled();
    expect(fs.readFileSync(path.join(rootDir, '.claude/skills/limrun-xcode/SKILL.md'), 'utf8')).toBe(
      '# Pinned skill\n',
    );
    expect(JSON.parse(log.mock.calls[0]![0]!)).toMatchObject({
      source: { repository: 'limrun-inc/skills', ref: source.ref, commit: source.commit },
      results: [{ skill: 'limrun-xcode', status: 'installed' }],
    });
    expect(source.cleanup).toHaveBeenCalled();
  });

  test('requires a ref value before fetching or installing', async () => {
    const command = new SkillsInstall(['--ref'], config);
    await expect(command.run()).rejects.toThrow();
    expect(loadRemoteSkills).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(rootDir, '.claude'))).toBe(false);
  });

  test('installs Codex into .agents/skills, the folder Codex reads, once when Cursor shares it', async () => {
    const command = new SkillsInstall(['--agents', 'codex', '--agents', 'cursor', '--json'], config);
    const log = jest.spyOn(command, 'log').mockImplementation(() => {});
    await command.run();
    expect(fs.readFileSync(path.join(rootDir, '.agents/skills/limrun-xcode/SKILL.md'), 'utf8')).toBe(
      '# Pinned skill\n',
    );
    expect(fs.existsSync(path.join(rootDir, '.codex'))).toBe(false);
    const output = JSON.parse(log.mock.calls[0]![0] as string);
    expect(output.results.map((r: { agent: string; status: string }) => [r.agent, r.status])).toEqual([
      ['codex', 'installed'],
      ['cursor', 'installed'],
    ]);
  });

  test.each([
    [[], true],
    [['--no-agents-md'], false],
    [['--scope', 'global'], false],
  ])('with %j, points AGENTS.md at the @limrun/api guides: %s', async (args, expected) => {
    jest.spyOn(os, 'homedir').mockReturnValue(path.join(rootDir, 'home'));
    fs.writeFileSync('package.json', JSON.stringify({ dependencies: { '@limrun/api': '*' } }));
    fs.mkdirSync('node_modules/@limrun/api/docs', { recursive: true });
    fs.writeFileSync('node_modules/@limrun/api/docs/README.md', '# Guides');
    const command = new SkillsInstall([...args, '--agents', 'codex', '--json'], config);
    const log = jest.spyOn(command, 'log').mockImplementation(() => {});
    await command.run();
    expect(fs.existsSync('AGENTS.md')).toBe(expected);
    expect(JSON.parse(log.mock.calls[0]![0] as string).instructions).toHaveLength(expected ? 1 : 0);
  });
});
