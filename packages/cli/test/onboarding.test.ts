import fs from 'fs';
import os from 'os';
import path from 'path';

import { detectProject } from '../src/lib/project-detection';
import {
  applyProjectEnvApiKey,
  ensureSampleRepo,
  installProjectSkills,
  SAMPLE_APPS,
} from '../src/lib/onboarding';
import type { LoadedRemoteSkills } from '../src/lib/remote-skills';

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'limrun-cli-onboarding-test-'));
}

function writeFile(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}

function makeSkillSource(root: string, name: string, content = 'skill'): string {
  const skillDir = path.join(root, 'skills', name);
  fs.mkdirSync(skillDir, { recursive: true });
  fs.writeFileSync(path.join(skillDir, 'SKILL.md'), content);
  return skillDir;
}

function fakeRemoteSkills(root: string, names: string[]): LoadedRemoteSkills {
  return {
    owner: 'limrun-inc',
    repo: 'skills',
    ref: 'main',
    commit: 'test',
    rootDir: root,
    skillsRoot: path.join(root, 'skills'),
    skills: names.map((name) => ({
      name,
      description: name,
      defaultSelected: false,
      sourceDir: makeSkillSource(root, name, name),
    })),
    cleanup: jest.fn(),
  };
}

describe('lim run project detection', () => {
  test('detects a default Xcode native iOS app without counting bundle internals', () => {
    const root = makeTempDir();
    try {
      writeFile(path.join(root, 'App.xcodeproj', 'project.pbxproj'), '');
      writeFile(path.join(root, 'App.xcodeproj', 'project.xcworkspace', 'contents.xcworkspacedata'), '');
      writeFile(path.join(root, 'App', 'ContentView.swift'), '');

      expect(detectProject(root)).toMatchObject({
        kind: 'native-ios',
        projectDir: root,
      });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('detects native iOS apps in a conventional ios directory', () => {
    const root = makeTempDir();
    try {
      writeFile(path.join(root, 'ios', 'App.xcodeproj', 'project.pbxproj'), '');
      writeFile(path.join(root, 'ios', 'App', 'ContentView.swift'), '');

      expect(detectProject(root)).toMatchObject({
        kind: 'native-ios',
        projectDir: path.join(root, 'ios'),
      });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('prefers a root iOS app when nested stale sample projects also exist', () => {
    const root = makeTempDir();
    try {
      writeFile(path.join(root, 'App.xcodeproj', 'project.pbxproj'), '');
      writeFile(path.join(root, 'App', 'ContentView.swift'), '');
      writeFile(path.join(root, 'sample-native-app', 'sample-native-app.xcodeproj', 'project.pbxproj'), '');

      expect(detectProject(root)).toMatchObject({
        kind: 'native-ios',
        projectDir: root,
      });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('detects Expo apps, including prebuilt apps with nested ios projects', () => {
    const root = makeTempDir();
    try {
      writeFile(
        path.join(root, 'apps', 'mobile', 'package.json'),
        JSON.stringify({ dependencies: { expo: '~54.0.0' } }),
      );
      writeFile(path.join(root, 'apps', 'mobile', 'app.config.ts'), 'export default {};');
      fs.mkdirSync(path.join(root, 'apps', 'mobile', 'ios', 'Mobile.xcodeproj'), { recursive: true });

      expect(detectProject(root)).toMatchObject({
        kind: 'expo',
        projectDir: path.join(root, 'apps', 'mobile'),
      });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('falls back to sample for ambiguous or unsupported directories', () => {
    const root = makeTempDir();
    try {
      fs.mkdirSync(path.join(root, 'apps', 'one', 'One.xcodeproj'), { recursive: true });
      fs.mkdirSync(path.join(root, 'apps', 'two', 'Two.xcodeproj'), { recursive: true });
      expect(detectProject(root)).toEqual({ kind: 'sample' });

      fs.rmSync(root, { recursive: true, force: true });
      fs.mkdirSync(path.join(root, 'android'), { recursive: true });
      writeFile(path.join(root, 'settings.gradle'), 'pluginManagement {}');
      expect(detectProject(root)).toEqual({ kind: 'sample' });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('lim run skill installation', () => {
  test('installs selected skills into project-local agents and updates divergent directories', async () => {
    const projectRoot = makeTempDir();
    const sourceRoot = makeTempDir();
    try {
      const source = fakeRemoteSkills(sourceRoot, ['limrun-xcode', 'limrun-ios-simulator']);
      writeFile(path.join(projectRoot, '.claude', 'skills', 'limrun-xcode', 'SKILL.md'), 'local changes');

      const results = await installProjectSkills({
        projectRoot,
        skillNames: ['limrun-xcode', 'limrun-ios-simulator'],
        source,
      });

      expect(results).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ skill: 'limrun-xcode', agent: 'cursor', status: 'installed' }),
          expect.objectContaining({ skill: 'limrun-xcode', agent: 'claude', status: 'updated' }),
          expect.objectContaining({ skill: 'limrun-ios-simulator', agent: 'cursor', status: 'installed' }),
          expect.objectContaining({ skill: 'limrun-ios-simulator', agent: 'claude', status: 'installed' }),
        ]),
      );
      expect(
        fs.readFileSync(path.join(projectRoot, '.agents', 'skills', 'limrun-xcode', 'SKILL.md'), 'utf8'),
      ).toBe('limrun-xcode');
      expect(
        fs.readFileSync(path.join(projectRoot, '.claude', 'skills', 'limrun-xcode', 'SKILL.md'), 'utf8'),
      ).toBe('limrun-xcode');
      expect(
        fs.readFileSync(
          path.join(projectRoot, '.agents', 'skills', 'limrun-ios-simulator', 'SKILL.md'),
          'utf8',
        ),
      ).toBe('limrun-ios-simulator');
      expect(
        fs.readFileSync(
          path.join(projectRoot, '.claude', 'skills', 'limrun-ios-simulator', 'SKILL.md'),
          'utf8',
        ),
      ).toBe('limrun-ios-simulator');
    } finally {
      fs.rmSync(projectRoot, { recursive: true, force: true });
      fs.rmSync(sourceRoot, { recursive: true, force: true });
    }
  });

  test('adds missing skills past a damaged npx lock file and a file in the way', async () => {
    const projectRoot = makeTempDir();
    const sourceRoot = makeTempDir();
    try {
      const installed = path.join(projectRoot, '.claude', 'skills', 'limrun-xcode', 'SKILL.md');
      writeFile(installed, 'maybe from npx skills');
      writeFile(path.join(projectRoot, '.claude', 'skills', 'limrun-gradle'), 'not a folder');
      writeFile(path.join(projectRoot, 'skills-lock.json'), '<<<<<<< HEAD');

      const results = await installProjectSkills({
        projectRoot,
        skillNames: ['limrun-xcode', 'limrun-gradle'],
        source: fakeRemoteSkills(sourceRoot, ['limrun-xcode', 'limrun-gradle']),
      });

      expect(results.map(({ skill, agent, status }) => `${skill} ${agent} ${status}`).sort()).toEqual([
        'limrun-gradle claude installed',
        'limrun-gradle cursor installed',
        'limrun-xcode claude unchanged',
        'limrun-xcode cursor installed',
      ]);
      expect(fs.readFileSync(installed, 'utf8')).toBe('maybe from npx skills');
    } finally {
      fs.rmSync(projectRoot, { recursive: true, force: true });
      fs.rmSync(sourceRoot, { recursive: true, force: true });
    }
  });
});

describe('lim run project env setup', () => {
  const originalApiKey = process.env['LIM_API_KEY'];

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env['LIM_API_KEY'];
    } else {
      process.env['LIM_API_KEY'] = originalApiKey;
    }
  });

  test.each([
    'LIM_API_KEY=lim_local_key\n',
    'export LIM_API_KEY="lim_local_key" # project key\r\n',
    "LIM_API_KEY='lim_local_key'\n",
  ])('loads LIM_API_KEY from project .env.local before login: %j', (contents) => {
    const projectRoot = makeTempDir();
    try {
      delete process.env['LIM_API_KEY'];
      writeFile(path.join(projectRoot, '.env'), 'LIM_API_KEY=lim_env_key\n');
      writeFile(path.join(projectRoot, '.env.local'), contents);

      expect(applyProjectEnvApiKey(projectRoot)).toEqual({
        apiKey: 'lim_local_key',
        path: path.join(projectRoot, '.env.local'),
      });
      expect(process.env['LIM_API_KEY']).toBe('lim_local_key');
    } finally {
      fs.rmSync(projectRoot, { recursive: true, force: true });
    }
  });

  test('does not override an explicit process LIM_API_KEY with project env files', () => {
    const projectRoot = makeTempDir();
    try {
      process.env['LIM_API_KEY'] = 'lim_shell_key';
      writeFile(path.join(projectRoot, '.env.local'), 'LIM_API_KEY=lim_local_key\n');

      expect(applyProjectEnvApiKey(projectRoot).apiKey).toBe('lim_local_key');
      expect(process.env['LIM_API_KEY']).toBe('lim_shell_key');
    } finally {
      fs.rmSync(projectRoot, { recursive: true, force: true });
    }
  });

  test('lets .env.local override a value loaded from .env', () => {
    const projectRoot = makeTempDir();
    try {
      process.env['LIM_API_KEY'] = 'lim_env_key';
      writeFile(path.join(projectRoot, '.env'), 'LIM_API_KEY=lim_env_key\n');
      writeFile(path.join(projectRoot, '.env.local'), 'LIM_API_KEY=lim_local_key\n');

      applyProjectEnvApiKey(projectRoot);

      expect(process.env['LIM_API_KEY']).toBe('lim_local_key');
    } finally {
      fs.rmSync(projectRoot, { recursive: true, force: true });
    }
  });
});

describe('lim run sample repo handling', () => {
  test('clones missing sample dir with the Swift repository by default', async () => {
    const root = makeTempDir();
    const calls: Array<{ args: string[]; cwd?: string }> = [];
    try {
      const sample = await ensureSampleRepo({
        cwd: root,
        git: async (args, cwd) => {
          calls.push(cwd === undefined ? { args } : { args, cwd });
          return '';
        },
      });

      expect(sample).toEqual({ path: path.join(root, SAMPLE_APPS.swift.dir), reused: false });
      expect(calls).toEqual([
        {
          args: ['clone', '--depth', '1', SAMPLE_APPS.swift.repo, SAMPLE_APPS.swift.dir],
          cwd: root,
        },
      ]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test.each(['expo56', 'bazel'] as const)('clones the %s sample into its own directory', async (kind) => {
    const root = makeTempDir();
    const calls: Array<{ args: string[]; cwd?: string }> = [];
    try {
      const sample = await ensureSampleRepo({
        cwd: root,
        sample: SAMPLE_APPS[kind],
        git: async (args, cwd) => {
          calls.push(cwd === undefined ? { args } : { args, cwd });
          return '';
        },
      });

      expect(sample).toEqual({ path: path.join(root, SAMPLE_APPS[kind].dir), reused: false });
      expect(calls).toEqual([
        {
          args: ['clone', '--depth', '1', SAMPLE_APPS[kind].repo, SAMPLE_APPS[kind].dir],
          cwd: root,
        },
      ]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('reuses existing sample dir only when origin matches', async () => {
    const root = makeTempDir();
    try {
      fs.mkdirSync(path.join(root, SAMPLE_APPS.swift.dir), { recursive: true });

      await expect(
        ensureSampleRepo({
          cwd: root,
          git: async () => `${SAMPLE_APPS.swift.repo}.git`,
        }),
      ).resolves.toEqual({ path: path.join(root, SAMPLE_APPS.swift.dir), reused: true });

      await expect(
        ensureSampleRepo({
          cwd: root,
          git: async () => 'ssh://git@github.com/limrun-inc/sample-native-app',
        }),
      ).resolves.toEqual({ path: path.join(root, SAMPLE_APPS.swift.dir), reused: true });

      await expect(
        ensureSampleRepo({
          cwd: root,
          git: async () => 'https://github.com/example/not-the-sample.git',
        }),
      ).rejects.toThrow('already exists with origin');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('verifies the reused checkout against the selected sample repository', async () => {
    const root = makeTempDir();
    try {
      fs.mkdirSync(path.join(root, SAMPLE_APPS.expo56.dir), { recursive: true });

      await expect(
        ensureSampleRepo({
          cwd: root,
          sample: SAMPLE_APPS.expo56,
          git: async () => `${SAMPLE_APPS.expo56.repo}.git`,
        }),
      ).resolves.toEqual({ path: path.join(root, SAMPLE_APPS.expo56.dir), reused: true });

      await expect(
        ensureSampleRepo({
          cwd: root,
          sample: SAMPLE_APPS.expo56,
          git: async () => SAMPLE_APPS.swift.repo,
        }),
      ).rejects.toThrow('already exists with origin');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
