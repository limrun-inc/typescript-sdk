import { EventEmitter } from 'events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Run from './run';
import { CONFIG_KEYS, readConfig, registerCreatedInstance, writeConfig } from '../lib/config';
import { loadEnvFile } from '../lib/load-env';
import { SAMPLE_APPS, ensureLoggedIn, installProjectSkills } from '../lib/onboarding';

jest.mock('../lib/onboarding', () => ({
  ...jest.requireActual('../lib/onboarding'),
  ensureLoggedIn: jest.fn().mockResolvedValue(undefined),
  installProjectSkills: jest.fn().mockResolvedValue([]),
}));

jest.mock('../lib/config', () => ({
  ...jest.requireActual('../lib/config'),
  readConfig: jest.fn(jest.requireActual('../lib/config').readConfig),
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
    [{ requested: 'ios', instanceId: 'custom' }, 'ios'],
    [{ instanceId: 'macos_euna_abc' }, 'macos'],
    [{ instanceId: 'ios_euna_abc' }, 'ios'],
    [{ instanceId: 'windows_euna_abc' }, 'windows'],
    [{ sdkroots: ['macosx'] }, 'macos'],
    [{ sdkroots: ['iphoneos', 'macosx'] }, 'ios'],
    [{ sdkroots: ['iphoneos'] }, 'ios'],
    [{ requested: 'ios', sdkroots: ['macosx'] }, 'ios'],
  ])('%j runs on %s', (options, expected) => {
    expect(resolve(options)).toBe(expected);
  });

  it('refuses an ID of another platform', () => {
    expect(() => resolve({ requested: 'android', instanceId: 'ios_euna_abc' })).toThrow(
      'an Android instance',
    );
    expect(() => resolve({ requested: 'ios', instanceId: 'macos_euna_abc' })).toThrow(
      'macos_euna_abc is not an iOS instance. Pass its platform: lim run macos.',
    );
  });

  it('asks for the platform when the ID does not tell it', () => {
    expect(() => resolve({ instanceId: 'u/u123/preview' })).toThrow("Can't tell the platform");
  });

  it('keeps --ios-id as a hidden alias of ios --id', () => {
    expect(Run.flags['ios-id']).toMatchObject({ hidden: true, exclusive: ['id'] });
    expect(Run.args.platform.options).toEqual(['ios', 'macos', 'android', 'windows']);
  });
});

it('keeps the macOS and Android samples out of the iOS sample picker', () => {
  const ios = Object.values(SAMPLE_APPS).filter((sample) => sample.platform === 'ios');
  expect(ios.map((sample) => sample.kind)).toEqual(['swift', 'expo56', 'bazel']);
});

describe('lim run --api-key', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-run-key-'));
    jest.spyOn(process, 'cwd').mockReturnValue(dir);
    jest.replaceProperty(process, 'env', { HOME: dir, LIM_DISABLE_TELEMETRY: '1' });
    jest.mocked(readConfig).mockReturnValue({ apiKey: '', apiEndpoint: '', consoleEndpoint: '' });
    jest.mocked(writeConfig).mockClear();
  });
  afterEach(() => {
    jest.mocked(readConfig).mockImplementation(jest.requireActual('../lib/config').readConfig);
    jest.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // Runs lim run --api-key in an empty folder up to the sample flow.
  function keyRun(list: jest.Mock) {
    const cmd = new Run([], {} as never);
    Object.defineProperty(cmd, 'client', { value: { iosInstances: { list } } });
    Object.assign(cmd, {
      parse: async () => ({ args: { platform: 'ios' }, flags: { json: true, 'api-key': 'lim_flag' } }),
      runSampleFlow: async () => {},
    });
    return cmd.run();
  }

  it('does not save a key the access check rejects', async () => {
    await expect(keyRun(jest.fn().mockRejectedValue(new Error('401')))).rejects.toThrow('401');
    expect(writeConfig).not.toHaveBeenCalled();
  });

  it('saves a key that passes the access check', async () => {
    await keyRun(jest.fn().mockResolvedValue([]));
    expect(writeConfig).toHaveBeenCalledWith({ [CONFIG_KEYS.apiKey]: 'lim_flag' });
  });
});

const readyEmulator = {
  metadata: { id: 'android_test' },
  status: {
    state: 'ready',
    apiUrl: 'https://emu.example',
    signedStreamUrl: 'https://console.example/signed',
  },
};

function androidRun({
  androidInstanceId = 'android_test' as string | null,
  exitCode = 0,
  stderr = [] as string[],
  status = { attached: true, installedLastBuild: true } as object,
} = {}) {
  const cmd = new Run([], {} as never);
  const calls: string[] = [];
  const stdout = new EventEmitter();
  const stderrStream = new EventEmitter();
  const gradle = {
    attachEmulator: jest.fn(async () => {
      calls.push('attachEmulator');
      return status;
    }),
    getEmulator: jest.fn(async () => status),
    sync: jest.fn(async () => {
      calls.push('sync');
    }),
    gradlebuild: jest.fn(() => {
      calls.push('gradlebuild');
      const result = new Promise((resolve) =>
        setImmediate(() => {
          for (const line of stderr) stderrStream.emit('data', line);
          resolve({ exitCode });
        }),
      );
      return Object.assign(result, { stdout, stderr: stderrStream });
    }),
  };
  const client = {
    androidInstances: {
      get: jest.fn().mockResolvedValue(readyEmulator),
      create: jest.fn(async () => {
        calls.push('createEmulator');
        return readyEmulator;
      }),
      delete: jest.fn().mockResolvedValue(undefined),
    },
    gradleInstances: {
      create: jest.fn().mockResolvedValue({ metadata: { id: 'gradle_test' } }),
      createClient: async () => gradle,
    },
  };
  Object.defineProperty(cmd, 'client', { value: client });
  Object.assign(cmd, {
    platform: 'android',
    androidInstanceId: androidInstanceId ?? undefined,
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
    client,
    gradle,
    calls,
    launch: () => launch.buildAndLaunchProject({ projectRoot: '/repo', failureLabel: 'Build failed' }),
  };
}

describe('lim run android', () => {
  it('uses the injected identity without a login, an iOS grant or a key in the Android project', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-run-identity-'));
    try {
      fs.writeFileSync(path.join(dir, 'settings.gradle'), "rootProject.name = 'example'");
      fs.writeFileSync(path.join(dir, 'build.gradle'), "plugins { id 'com.android.application' }");
      jest.spyOn(process, 'cwd').mockReturnValue(dir);
      jest.replaceProperty(process, 'env', {
        HOME: dir,
        LIM_DISABLE_TELEMETRY: '1',
        LIMRUN_WORKLOAD_IDENTITY_TOKEN_INJECTED: 'true',
      });
      fs.writeFileSync(path.join(dir, '.env'), 'LIM_API_KEY=project-key\n');
      fs.writeFileSync(path.join(dir, '.env.local'), 'LIM_API_KEY=local-key\n');
      loadEnvFile(path.join(dir, '.env'));
      jest.mocked(ensureLoggedIn).mockClear();
      const cmd = new Run([], {} as never);
      const output = jest.fn();
      Object.defineProperty(cmd, 'client', { value: {} });
      Object.assign(cmd, {
        parse: async () => ({ args: { platform: 'android' }, flags: { json: true, daemon: false } }),
        buildAndLaunchProject: async () => 'https://console.example/android',
        outputJson: output,
      });

      await cmd.run();

      expect(output).toHaveBeenCalledWith({
        platform: 'android',
        streamUrl: 'https://console.example/android',
      });
      expect(ensureLoggedIn).not.toHaveBeenCalled();
      expect(process.env['LIM_API_KEY']).toBeUndefined();
      expect(fs.readFileSync(path.join(dir, '.env'), 'utf8')).toBe('LIM_API_KEY=project-key\n');
    } finally {
      jest.restoreAllMocks();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('attaches the emulator before building and checks the install the build made', async () => {
    const { client, gradle, calls, launch } = androidRun();

    await expect(launch()).resolves.toBe('https://console.example/signed');

    expect(client.gradleInstances.create).toHaveBeenCalledWith(expect.objectContaining({ wait: true }));
    expect(client.gradleInstances.create.mock.calls[0]?.[0]?.reuseIfExists).not.toBe(true);
    expect(calls).toEqual(['attachEmulator', 'sync', 'gradlebuild']);
    expect(gradle.getEmulator).toHaveBeenCalled();
    expect(client.androidInstances.create).not.toHaveBeenCalled();
  });

  it('creates an emulator after a successful build when no ID is given', async () => {
    const { client, calls, launch } = androidRun({ androidInstanceId: null });

    await expect(launch()).resolves.toBe('https://console.example/signed');

    expect(calls).toEqual(['sync', 'gradlebuild', 'createEmulator', 'attachEmulator']);
    expect(client.androidInstances.create).toHaveBeenCalledWith(expect.objectContaining({ wait: true }));
  });

  it('turns the install warning into an error with a way out', async () => {
    const { client, launch } = androidRun({
      stderr: [
        'Warning: failed to sync APK to emulator: Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: Existing package com.example.app signatures do not match newer version; ignoring!]',
      ],
      status: { attached: true, installedLastBuild: false },
    });

    await expect(launch()).rejects.toThrow(
      'lim android adb-shell --id android_test -- pm uninstall com.example.app',
    );
    // The caller's emulator is never deleted.
    expect(client.androidInstances.delete).not.toHaveBeenCalled();
  });

  it('fails when the attached emulator did not get the build', async () => {
    const { launch } = androidRun({ status: { attached: true, installedLastBuild: false } });

    await expect(launch()).rejects.toThrow('the built app was not installed on it');
  });

  it('deletes the emulator it created when the install fails', async () => {
    const { client, launch } = androidRun({
      androidInstanceId: null,
      status: { attached: true, installedLastBuild: false, installError: 'boom' },
    });

    await expect(launch()).rejects.toThrow('Failed to install the built app on the emulator: boom');
    expect(client.androidInstances.delete).toHaveBeenCalledWith('android_test');
  });

  it('does not create an emulator when the build fails', async () => {
    const { client, launch } = androidRun({ androidInstanceId: null, exitCode: 1 });

    await expect(launch()).rejects.toThrow('Build failed with exit code 1');
    expect(client.androidInstances.create).not.toHaveBeenCalled();
  });

  it('clones the Kotlin sample', () => {
    expect(SAMPLE_APPS.android).toMatchObject({
      platform: 'android',
      repo: 'https://github.com/limrun-inc/sample-kotlin-minapi-33',
    });
  });
});

describe('Android project selection', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-run-android-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function command(platform: string) {
    const cmd = new Run([], {} as never);
    Object.assign(cmd, { platform });
    return cmd as unknown as {
      resolvePlatform(options: object): string;
      projectForPlatform(detection: object, androidDir: string | undefined): object | undefined;
      projectSkills(project: object): string[];
      ensureProjectTargetsPlatform(project: object): void;
    };
  }

  it.each([
    [{ instanceId: 'android_euna_abc' }, 'android'],
    [{ androidDir: '/repo' }, 'android'],
  ])('%j runs on %s', (options, expected) => {
    expect(command('ios').resolvePlatform({ detection: { kind: 'sample' }, ...options })).toBe(expected);
  });

  it('keeps iOS as the default when an Xcode project sits next to the Android app', () => {
    const detection = { kind: 'native-ios', projectDir: '/repo/ios' };
    expect(command('ios').resolvePlatform({ detection, androidDir: '/repo/android' })).toBe('ios');
  });

  it('builds the Android app, not the Xcode project next to it', () => {
    const detection = { kind: 'native-ios', projectDir: '/repo/ios' };
    expect(command('android').projectForPlatform(detection, '/repo/android')).toEqual({
      kind: 'android',
      projectDir: '/repo/android',
    });
  });

  it('builds an Expo app with Gradle and adds the Expo skill', () => {
    const cmd = command('android');
    const detection = { kind: 'expo', projectDir: '/repo' };
    const project = cmd.projectForPlatform(detection, undefined)!;
    expect(project).toBe(detection);
    expect(cmd.projectSkills(project)).toEqual([
      'limrun-gradle',
      'limrun-android-emulator',
      'limrun-expo-development',
    ]);
  });

  it('refuses an iOS-only project', () => {
    const projectDir = tempDir;
    expect(() => command('android').ensureProjectTargetsPlatform({ kind: 'native-ios', projectDir })).toThrow(
      /iOS project .* with no Android app/,
    );
  });
});

describe('lim run windows', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-windows-'));
    jest.spyOn(process, 'cwd').mockReturnValue(dir);
    jest.replaceProperty(process, 'env', {});
    jest.mocked(ensureLoggedIn).mockClear();
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    jest.restoreAllMocks();
  });

  it('keeps injected identity instead of requesting a browser login', async () => {
    process.env['LIMRUN_WORKLOAD_IDENTITY_TOKEN_INJECTED'] = 'true';
    fs.writeFileSync(path.join(dir, '.env.local'), 'LIM_API_KEY=local-key\n');
    const { run, windowsInstances } = windows();
    await run('https://example.com/app.msi', 'windows_test');
    expect(process.env['LIM_API_KEY']).toBeUndefined();
    expect(ensureLoggedIn).not.toHaveBeenCalled();
    expect(windowsInstances.get).toHaveBeenCalledWith('windows_test');
  });

  it.each([
    ['from-startup', 'project-key'],
    [undefined, 'project-key'],
    ['external-key', 'external-key'],
  ])('applies the project override before choosing credentials with %s', async (current, expected) => {
    fs.writeFileSync(path.join(dir, '.env'), 'LIM_API_KEY=from-startup\n');
    fs.writeFileSync(path.join(dir, '.env.local'), 'LIM_API_KEY=project-key\n');
    if (current) process.env['LIM_API_KEY'] = current;
    if (current === 'external-key') process.env['LIMRUN_WORKLOAD_IDENTITY_TOKEN_INJECTED'] = 'true';
    await windows().run('https://example.com/app.msi', 'windows_test');
    expect(process.env['LIM_API_KEY']).toBe(expected);
    expect(ensureLoggedIn).toHaveBeenCalledWith(expect.objectContaining({ apiKey: expected }));
  });

  it('stops before creating a VM if sign-in fails', async () => {
    const { run, windowsInstances } = windows();
    jest.mocked(ensureLoggedIn).mockRejectedValueOnce(new Error('sign-in cancelled'));
    await expect(run('https://example.com/app.msi')).rejects.toThrow('sign-in cancelled');
    expect(windowsInstances.create).not.toHaveBeenCalled();
  });

  function windows(fail = false) {
    const cmd = new Run([], {} as never);
    const instance = { metadata: { id: 'windows_test' } };
    const guest = {
      installApp: jest.fn(async () => {
        if (fail) throw new Error('installer failed');
        return { bundleId: 'example.exe' };
      }),
      disconnect: jest.fn(),
    };
    const windowsInstances = {
      get: jest.fn().mockResolvedValue(instance),
      create: jest.fn().mockResolvedValue(instance),
      createClient: jest.fn().mockResolvedValue(guest),
      delete: jest.fn(),
    };
    Object.defineProperty(cmd, 'client', { value: { windowsInstances } });
    Object.assign(cmd, {
      withAuth: async (fn: () => Promise<unknown>) => fn(),
      outputResult: jest.fn(),
      consoleStreamUrl: () => 'https://console.example/stream/windows_test',
    });
    return {
      windowsInstances,
      guest,
      run: (url: string, id?: string) =>
        (cmd as unknown as { runWindows(url: string, id?: string): Promise<void> }).runWindows(url, id),
    };
  }
  it('opens the installer on a supplied VM and releases its connection', async () => {
    const { run, guest, windowsInstances } = windows();
    await run('https://example.com/app.msi', 'windows_test');
    expect(windowsInstances.create).not.toHaveBeenCalled();
    expect(guest.installApp).toHaveBeenCalledWith('https://example.com/app.msi', {
      launchMode: 'ForegroundIfRunning',
    });
    expect(guest.disconnect).toHaveBeenCalled();
  });
  it('rejects a local path before allocating a VM', async () => {
    const { run, windowsInstances } = windows();
    await expect(run('app.msi')).rejects.toThrow('installer URL');
    expect(windowsInstances.create).not.toHaveBeenCalled();
  });
  it('reports both the install failure and the VM to check if cleanup fails', async () => {
    const { run, windowsInstances } = windows(true);
    windowsInstances.delete.mockRejectedValueOnce(new Error('request timed out'));
    await expect(run('https://example.com/app.exe')).rejects.toThrow(/installer failed.*windows_test/);
  });

  it.each([undefined, 'windows_test'])('on failure deletes only a new VM (id %s)', async (id) => {
    const { run, windowsInstances, guest } = windows(true);
    await expect(run('https://example.com/app.exe', id)).rejects.toThrow('installer failed');
    expect(windowsInstances.delete).toHaveBeenCalledTimes(id ? 0 : 1);
    expect(guest.disconnect).toHaveBeenCalled();
  });
});

describe('lim run skills', () => {
  it('builds the project when the skills cannot be installed', async () => {
    const eperm = Object.assign(new Error("EPERM: operation not permitted, rename '.agents/skills/x.tmp'"), {
      code: 'EPERM',
    });
    jest.mocked(installProjectSkills).mockRejectedValueOnce(eperm);
    const cmd = new Run([], {} as never);
    const buildAndLaunchProject = jest.fn().mockResolvedValue('https://console.example/stream/ios_test');
    const warn = jest.fn();
    Object.assign(cmd, {
      platform: 'ios',
      _parsedFlags: {},
      reporter: {
        success: jest.fn(),
        withProgress: (_label: string, fn: () => Promise<unknown>) => fn(),
      },
      buildAndLaunchProject,
      warn,
      info: jest.fn(),
      output: jest.fn(),
      outputNextSteps: jest.fn(),
    });
    const setup = cmd as unknown as {
      setupExistingProject(detection: object, skillNames: string[]): Promise<void>;
    };

    await setup.setupExistingProject({ kind: 'expo', projectDir: '/repo' }, ['limrun-xcode']);

    expect(buildAndLaunchProject).toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('EPERM'));
  });
});
