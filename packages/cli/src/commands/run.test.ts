import { EventEmitter } from 'events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Run from './run';
import { CONFIG_KEYS, readConfig, registerCreatedInstance, writeConfig } from '../lib/config';
import { SAMPLE_APPS } from '../lib/onboarding';

jest.mock('../lib/config', () => ({
  ...jest.requireActual('../lib/config'),
  readConfig: jest.fn(),
  registerCreatedInstance: jest.fn(),
  writeConfig: jest.fn(),
}));

const sandbox = { metadata: { id: 'xcode_test' } };
const readyMac = {
  metadata: { id: 'macos_test' },
  status: { state: 'ready', apiUrl: 'https://mac.example', token: 'mac-token' },
};

function buildProcess(exitCode: number) {
  return Object.assign(Promise.resolve({ exitCode }), {
    stdout: new EventEmitter(),
    stderr: new EventEmitter(),
  });
}

function macRun(macos: object = readyMac, exitCode = 0, macosInstanceId: string | null = 'macos_test') {
  const cmd = new Run([], {} as never);
  const calls: string[] = [];
  const xcode = {
    attachMacOS: jest.fn(async () => {
      calls.push('attachMacOS');
      return { attached: true };
    }),
    attachSimulator: jest.fn(),
    sync: jest.fn(async () => {
      calls.push('sync');
    }),
    xcodebuild: jest.fn(() => {
      calls.push('xcodebuild');
      return buildProcess(exitCode);
    }),
  };
  const client = {
    macosInstances: { get: jest.fn().mockResolvedValue(macos), create: jest.fn().mockResolvedValue(macos) },
    iosInstances: { create: jest.fn(), get: jest.fn() },
    xcodeInstances: { create: jest.fn().mockResolvedValue(sandbox), createClient: async () => xcode },
  };
  Object.defineProperty(cmd, 'client', { value: client });
  Object.assign(cmd, {
    platform: 'macos',
    macosInstanceId: macosInstanceId ?? undefined,
    _parsedFlags: { 'no-snapshot': true },
    withAuth: async (fn: () => Promise<unknown>) => fn(),
    reporter: {
      withProgress: (_label: string, fn: () => Promise<unknown>) => fn(),
      start: jest.fn(),
      stop: jest.fn(),
      appendLog: jest.fn(),
    },
    outputProjectRecovery: jest.fn(),
    consoleStreamUrl: (id: string) => `https://console.example/stream/${id}`,
    info: jest.fn(),
  });
  const launch = cmd as unknown as { buildAndLaunchProject(options: object): Promise<string> };
  return {
    cmd,
    client,
    xcode,
    calls,
    launch: () => launch.buildAndLaunchProject({ projectRoot: '/repo', failureLabel: 'Build failed' }),
  };
}

describe('lim run macos', () => {
  it('attaches the Mac before building with the macosx SDK and returns its console URL', async () => {
    const { client, xcode, calls, launch } = macRun();

    await expect(launch()).resolves.toBe('https://console.example/stream/macos_test');

    expect(client.macosInstances.get).toHaveBeenCalledWith('macos_test');
    expect(client.xcodeInstances.create).toHaveBeenCalledWith(
      expect.objectContaining({ reuseIfExists: true }),
    );
    expect(xcode.attachMacOS).toHaveBeenCalledWith(readyMac);
    expect(calls).toEqual(['attachMacOS', 'sync', 'xcodebuild']);
    expect(xcode.xcodebuild).toHaveBeenCalledWith({ sdk: 'macosx' });
    expect(registerCreatedInstance).toHaveBeenCalledWith(readyMac);
    // No simulator is created or attached for a Mac run.
    expect(client.iosInstances.create).not.toHaveBeenCalled();
    expect(xcode.attachSimulator).not.toHaveBeenCalled();
  });

  it('refuses a macOS instance that is not ready before creating a sandbox', async () => {
    const { client, launch } = macRun({ metadata: { id: 'macos_test' }, status: { state: 'creating' } });

    await expect(launch()).rejects.toThrow('macOS instance macos_test is creating, not ready');
    expect(client.xcodeInstances.create).not.toHaveBeenCalled();
  });

  it('fails when the Mac build fails', async () => {
    const { launch } = macRun(readyMac, 65);

    await expect(launch()).rejects.toThrow('Build failed with exit code 65');
  });

  it('creates a Mac before building when no ID is given', async () => {
    const { client, xcode, launch } = macRun(readyMac, 0, null);

    await expect(launch()).resolves.toBe('https://console.example/stream/macos_test');

    expect(client.macosInstances.get).not.toHaveBeenCalled();
    expect(client.macosInstances.create).toHaveBeenCalledWith(
      expect.objectContaining({ wait: true, reuseIfExists: true }),
    );
    expect(xcode.attachMacOS).toHaveBeenCalledWith(readyMac);
    expect(client.macosInstances.create.mock.invocationCallOrder[0]).toBeLessThan(
      xcode.xcodebuild.mock.invocationCallOrder[0]!,
    );
  });

  it('picks the macOS sample without prompting', async () => {
    const cmd = new Run([], {} as never);
    Object.assign(cmd, { platform: 'macos' });
    const prompt = cmd as unknown as { promptSampleKind(): Promise<string> };

    await expect(prompt.promptSampleKind()).resolves.toBe('macos');
    expect(SAMPLE_APPS.macos).toMatchObject({
      platform: 'macos',
      repo: 'https://github.com/limrun-inc/sample-macos-app',
      dir: 'sample-macos-app',
    });
  });

  describe('project check', () => {
    let tempDir: string;

    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-run-macos-'));
    });

    afterEach(() => {
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    function project(sdkroot: string): string {
      const xcodeproj = path.join(tempDir, 'App.xcodeproj');
      fs.mkdirSync(xcodeproj);
      fs.writeFileSync(path.join(xcodeproj, 'project.pbxproj'), `SDKROOT = ${sdkroot};\n`);
      return tempDir;
    }

    function ensureMacProject(detection: object, platform = 'macos'): void {
      const cmd = new Run([], {} as never);
      Object.assign(cmd, { platform });
      (
        cmd as unknown as { ensureProjectTargetsPlatform(detection: object): void }
      ).ensureProjectTargetsPlatform(detection);
    }

    it('accepts a native project with a Mac target', () => {
      const projectDir = project('macosx');
      expect(() => ensureMacProject({ kind: 'native-ios', projectDir })).not.toThrow();
    });

    it('refuses an iOS-only project instead of building it for the Mac', () => {
      const projectDir = project('iphoneos');
      expect(() => ensureMacProject({ kind: 'native-ios', projectDir })).toThrow(
        /iOS project .* with no macOS target/,
      );
    });

    it('refuses to run a Mac-only project on a simulator', () => {
      const projectDir = project('macosx');
      expect(() => ensureMacProject({ kind: 'native-ios', projectDir }, 'ios')).toThrow(
        /Mac project .* with no iOS target/,
      );
    });

    it('refuses an Expo project', () => {
      expect(() => ensureMacProject({ kind: 'expo', projectDir: tempDir })).toThrow(
        /Expo project .* with no macOS target/,
      );
    });
  });
});

describe('platform selection', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-run-platform-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function resolve(options: { requested?: string; instanceId?: string; sdkroots?: string[] }) {
    let detection: object = { kind: 'sample' };
    if (options.sdkroots) {
      const xcodeproj = path.join(tempDir, 'App.xcodeproj');
      fs.mkdirSync(xcodeproj);
      fs.writeFileSync(
        path.join(xcodeproj, 'project.pbxproj'),
        options.sdkroots.map((sdk) => `SDKROOT = ${sdk};\n`).join(''),
      );
      detection = { kind: 'native-ios', projectDir: tempDir };
    }
    const cmd = new Run([], {} as never) as unknown as {
      resolvePlatform(options: object): string;
    };
    return cmd.resolvePlatform({ ...options, detection });
  }

  it.each([
    [{}, 'ios'],
    [{ requested: 'macos' }, 'macos'],
    [{ instanceId: 'macos_euna_abc' }, 'macos'],
    [{ instanceId: 'ios_euna_abc' }, 'ios'],
    [{ sdkroots: ['macosx'] }, 'macos'],
    [{ sdkroots: ['iphoneos', 'macosx'] }, 'ios'],
    [{ sdkroots: ['iphoneos'] }, 'ios'],
    [{ requested: 'ios', sdkroots: ['macosx'] }, 'ios'],
  ])('%j runs on %s', (options, expected) => {
    expect(resolve(options)).toBe(expected);
  });

  it('refuses an ID of another platform', () => {
    expect(() => resolve({ requested: 'ios', instanceId: 'macos_euna_abc' })).toThrow(
      'macos_euna_abc is not an iOS instance. Pass its platform: lim run macos.',
    );
  });

  it('asks for the platform when the ID does not tell it', () => {
    expect(() => resolve({ instanceId: 'u/u123/preview' })).toThrow("Can't tell the platform");
  });

  it('keeps --ios-id as a hidden alias of ios --id', () => {
    expect(Run.flags['ios-id']).toMatchObject({ hidden: true, exclusive: ['id'] });
    expect(Run.args.platform.options).toEqual(['ios', 'macos']);
  });
});

it('keeps the macOS sample out of the iOS sample picker', () => {
  const ios = Object.values(SAMPLE_APPS).filter((sample) => sample.platform === 'ios');
  expect(ios.map((sample) => sample.kind)).toEqual(['swift', 'expo56', 'bazel']);
});

describe('lim run --api-key', () => {
  function keyRun(list: jest.Mock) {
    const cmd = new Run([], {} as never);
    Object.defineProperty(cmd, 'client', { value: { iosInstances: { list } } });
    let step = 0;
    Object.assign(cmd, {
      _parsedFlags: { 'api-key': 'lim_flag' },
      // Run the access check, then stop before the sample is cloned.
      reporter: {
        withProgress: (_label: string, fn: () => Promise<unknown>) =>
          step++ === 0 ? fn() : Promise.reject(new Error('stop')),
      },
      info: jest.fn(),
    });
    return (cmd as unknown as { runSampleFlow(allowAuthRetry: boolean): Promise<void> }).runSampleFlow(false);
  }

  beforeEach(() => {
    jest.mocked(readConfig).mockReturnValue({ apiKey: '', apiEndpoint: '', consoleEndpoint: '' });
    jest.mocked(writeConfig).mockClear();
  });

  it('does not save a key the access check rejects', async () => {
    await expect(keyRun(jest.fn().mockRejectedValue(new Error('401')))).rejects.toThrow('401');
    expect(writeConfig).not.toHaveBeenCalled();
  });

  it('saves a key that passes the access check', async () => {
    await expect(keyRun(jest.fn().mockResolvedValue([]))).rejects.toThrow('stop');
    expect(writeConfig).toHaveBeenCalledWith({ [CONFIG_KEYS.apiKey]: 'lim_flag' });
  });
});
