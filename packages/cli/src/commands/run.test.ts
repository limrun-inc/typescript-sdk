import { EventEmitter } from 'events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Run from './run';
import { registerCreatedInstance } from '../lib/config';
import { SAMPLE_APPS } from '../lib/onboarding';

jest.mock('../lib/config', () => ({
  ...jest.requireActual('../lib/config'),
  registerCreatedInstance: jest.fn(),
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

function macRun(macos: object = readyMac, exitCode = 0) {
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
    macosInstances: { get: jest.fn().mockResolvedValue(macos) },
    iosInstances: { create: jest.fn(), get: jest.fn() },
    xcodeInstances: { create: jest.fn().mockResolvedValue(sandbox), createClient: async () => xcode },
  };
  Object.defineProperty(cmd, 'client', { value: client });
  Object.assign(cmd, {
    macosInstanceId: 'macos_test',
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

describe('lim run --macos-id', () => {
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

  it('picks the macOS sample without prompting', async () => {
    const cmd = new Run([], {} as never);
    Object.assign(cmd, { macosInstanceId: 'macos_test' });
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

    function ensureMacProject(detection: object): void {
      const cmd = new Run([], {} as never);
      (cmd as unknown as { ensureMacProject(detection: object): void }).ensureMacProject(detection);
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

    it('refuses an Expo project', () => {
      expect(() => ensureMacProject({ kind: 'expo', projectDir: tempDir })).toThrow(
        /Expo project .* with no macOS target/,
      );
    });
  });
});

it('keeps the macOS sample out of the iOS sample picker', () => {
  const ios = Object.values(SAMPLE_APPS).filter((sample) => sample.platform === 'ios');
  expect(ios.map((sample) => sample.kind)).toEqual(['swift', 'expo56', 'bazel']);
});
