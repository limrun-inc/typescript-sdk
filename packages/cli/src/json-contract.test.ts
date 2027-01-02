import { openInBrowser } from './lib/browser';
import { registerCreatedInstance } from './lib/config';
import { EventEmitter } from 'events';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { startDetached } from './lib/detached';
import {
  dumpAndroidHeap,
  ensureDaemonSession,
  getAndroidInstanceClient,
  getIosInstanceClient,
  reportAndroidMemory,
  reportIosMemory,
  sampleIosStacks,
  sendSessionCommand,
  streamAndroidBatteryEstimate,
  streamAndroidPerformance,
  streamIosPerformance,
} from './lib/instance-client-factory';
import { AppProfilingUnavailableError, SessionStreamRejectedError, Ios } from '@limrun/api';
import * as daemon from './lib/daemon';
import { loadXcodeVersionPreference } from './lib/config';
import { streamBuildCommand } from './lib/build-command-helpers';
import { syntheticInstanceId } from './lib/set-instance';

jest.mock('@limrun/api', () => ({ ...jest.requireActual('@limrun/api'), createInstanceClient: jest.fn() }));

jest.mock('./lib/browser', () => ({ openInBrowser: jest.fn() }));
jest.mock('./lib/detached', () => ({ ...jest.requireActual('./lib/detached'), startDetached: jest.fn() }));

jest.mock('child_process', () => ({ ...jest.requireActual('child_process'), spawn: jest.fn() }));
jest.mock('./lib/config', () => ({
  ...jest.requireActual('./lib/config'),
  registerCreatedInstance: jest.fn(({ metadata, status }) => ({ id: metadata.id, metadata, ...status })),
  loadXcodeVersionPreference: jest.fn().mockReturnValue(null),
  clearLastInstanceId: jest.fn(),
  writeConfig: jest.fn(),
  clearConfig: jest.fn(),
}));
jest.mock('./lib/instance-client-factory', () => ({
  ...jest.requireActual('./lib/instance-client-factory'),
  ensureDaemonSession: jest.fn(),
  getAndroidInstanceClient: jest.fn(),
  getIosInstanceClient: jest.fn(),
  sendSessionCommand: jest.fn(),
  streamIosPerformance: jest.fn(),
  sampleIosStacks: jest.fn(),
  reportIosMemory: jest.fn(),
  reportAndroidMemory: jest.fn(),
  dumpAndroidHeap: jest.fn(),
  streamAndroidPerformance: jest.fn(),
  streamAndroidBatteryEstimate: jest.fn(),
}));
jest.mock('./lib/daemon', () => ({
  ...jest.requireActual('./lib/daemon'),
  stopDaemon: jest.fn(),
  clearSession: jest.fn(),
  isDaemonRunning: jest.fn(),
  listActiveSessions: jest.fn(),
  getDaemonPid: jest.fn().mockReturnValue(123),
  spawnSessionDaemon: jest.fn(),
}));
jest.mock('./lib/backend', () => ({
  ...jest.requireActual('./lib/backend'),
  tunnelOrganization: jest.fn().mockResolvedValue('org_test'),
  findTunnel: jest.fn().mockResolvedValue({ id: 'tunnel_test' }),
  deleteTunnel: jest.fn(),
}));

const instance = {
  metadata: { id: 'android_useb_01m52x3ensfq9bebh7aegpd77q' },
  spec: { region: 'us-east2' },
  status: { state: 'ready', apiUrl: 'https://instance.example.test', token: 'test-token' },
};
const target = { id: instance.metadata.id, type: 'android', apiUrl: instance.status.apiUrl, token: 'test' };
let stdout: string;
let stderr: string;
let client: Record<string, jest.Mock>;
let cleanup: jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(openInBrowser).mockResolvedValue(true);
  jest.mocked(loadXcodeVersionPreference).mockReset().mockReturnValue(null);
  stdout = '';
  stderr = '';
  jest.spyOn(process.stdout, 'write').mockImplementation((chunk: any) => {
    stdout += String(chunk);
    return true;
  });
  jest.spyOn(process.stderr, 'write').mockImplementation((chunk: any) => {
    stderr += String(chunk);
    return true;
  });
  jest.spyOn(console, 'log').mockImplementation((...args) => {
    stdout += require('util').format(...args) + '\n';
  });
  jest.spyOn(console, 'error').mockImplementation((...args) => {
    stderr += require('util').format(...args) + '\n';
  });
  cleanup = jest.fn();
  client = Object.fromEntries(
    [
      'setText',
      'scrollScreen',
      'scrollElement',
      'tap',
      'typeText',
      'pressKey',
      'scroll',
      'openURL',
      'openUrl',
      'terminateApp',
      'toggleKeyboard',
      'performActions',
      'installApp',
      'launchApp',
      'setWifiBandwidth',
      'startRecording',
      'stopRecording',
      'startRecordingSession',
      'stopRecordingSession',
      'setPermission',
      'getPermission',
      'resetKeychain',
      'restartServices',
      'setOrientation',
    ].map((name) => [name, jest.fn().mockResolvedValue(undefined)]),
  );
  client.startRecordingSession!.mockResolvedValue('run-1');
  client.startRecording!.mockResolvedValue('run-1');
  jest.mocked(getAndroidInstanceClient).mockResolvedValue({ client, disconnect: cleanup } as never);
  jest.mocked(getIosInstanceClient).mockResolvedValue({ client, disconnect: cleanup } as never);
  jest.mocked(daemon.listActiveSessions).mockReturnValue([]);
  jest.mocked(daemon.isDaemonRunning).mockReturnValue(false);
  jest.mocked(spawn).mockReturnValue({ pid: 11656, unref: jest.fn() } as never);
  jest.mocked(startDetached).mockResolvedValue({ pid: 11656, logPath: '/tmp/connect.log', ready: {} });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

function command(name: string, args: Record<string, unknown> = {}, flags: Record<string, unknown> = {}) {
  const Class = require(`./commands/${name}`).default;
  const result = new Class([], {});
  Object.assign(result, {
    _parsedFlags: { json: true, ...flags } as Record<string, unknown>,
    parse: async () => ({ args, flags: { json: true, ...flags } }),
    setParsedFlags(value: Record<string, unknown>) {
      this._parsedFlags = value;
    },
    withAuth: (fn: () => unknown) => fn(),
    resolveAndroidInstance: () => target,
    resolveIosInstance: () => ({ ...target, type: 'ios' }),
    resolveDeviceInstance: () => target,
    resolveGradleTarget: () => target,
    resolveXcodeTarget: async () => target,
    resolveAndroidInstanceOrCreate: async () => target,
    resolveIosInstanceOrCreate: async () => target,
    resolveXcodeTargetOrCreate: async () => target,
    resolveGradleTargetOrCreate: async () => target,
    resolveXcodeClientForWork: async () => client,
    resolveXcodeClient: async () => client,
    resolveGradleClient: async () => client,
    resolveMacosClient: async () => ({ id: target.id, client }),
    resolveWindowsClient: async () => ({ id: target.id, client }),
    resolveChromeClient: async () => ({ id: target.id, client }),
    consoleStreamUrl: () => 'https://console.example.test',
    consoleBuildUrl: () => 'https://console.example.test/builds',
    signedStreamUrl: () => undefined,
  });
  const resource = {
    create: jest.fn().mockResolvedValue(instance),
    delete: jest.fn(),
    get: jest.fn().mockResolvedValue(instance),
  };
  Object.defineProperty(result, 'client', {
    value: {
      androidInstances: resource,
      iosInstances: resource,
      xcodeInstances: resource,
      gradleInstances: resource,
      assets: resource,
      get: jest.fn().mockResolvedValue({ type: 'organization', permissions: [] }),
    },
  });
  return result;
}

const actions: Array<[string, Record<string, unknown>, Record<string, unknown>, Record<string, unknown>]> = [
  ['tap', { x: 0, y: 200 }, {}, { x: 0, y: 200 }],
  ['type', { text: 'hello\nworld' }, { enter: false, 'require-focus': true }, { textLength: 11 }],
  ['press-key', { key: 'home' }, {}, { key: 'home', modifiers: [] }],
  ['scroll', { direction: 'down' }, { amount: 300 }, { direction: 'down', amount: 300 }],
  ['open-url', { url: 'https://example.test' }, {}, { url: 'https://example.test' }],
  ['terminate-app', { bundleId: 'com.example.app', packageName: 'com.example.app' }, {}, {}],
];
describe.each([false, true])('device actions with daemon=%s', (session) => {
  beforeEach(() => jest.mocked(ensureDaemonSession).mockResolvedValue(session));
  test.each(
    ['android', 'ios'].flatMap((platform) =>
      actions.map(([name, args, flags, expected]) => [`${platform}/${name}`, args, flags, expected] as const),
    ),
  )('%s emits the resolved target and action parameters', async (name, args, flags, expected) => {
    await command(name, args, flags).run();
    expect(JSON.parse(stdout)).toEqual({
      ok: true,
      instanceId: target.id,
      ...expected,
      ...(name === 'ios/type' ? { enter: false, requireFocus: true } : {}),
      ...(name === 'ios/terminate-app' ? { bundleId: args.bundleId } : {}),
      ...(name === 'android/terminate-app' ? { packageName: args.packageName } : {}),
    });
    if (session && name !== 'android/terminate-app') expect(sendSessionCommand).toHaveBeenCalled();
    else expect(cleanup).toHaveBeenCalledTimes(1);
  });
  test('iOS gesture results preserve parsed values and zero momentum', async () => {
    await command(
      'ios/scroll',
      { direction: 'up' },
      { amount: 500, momentum: '0', coordinate: '0,240' },
    ).run();
    expect(JSON.parse(stdout)).toEqual({
      ok: true,
      instanceId: target.id,
      direction: 'up',
      amount: 500,
      momentum: 0,
      coordinate: [0, 240],
    });
    stdout = '';
    await command('ios/swipe', {}, { from: '10,20', to: '30,40', duration: 800 }).run();
    expect(JSON.parse(stdout)).toEqual({
      ok: true,
      instanceId: target.id,
      from: [10, 20],
      to: [30, 40],
      durationMs: 800,
    });
  });
  test('keyboard toggle identifies the instance without inventing visibility', async () => {
    await command('ios/toggle-keyboard').run();
    expect(JSON.parse(stdout)).toEqual({ ok: true, instanceId: target.id });
  });
  test('iOS permissions report the app, service and status', async () => {
    await command('ios/permission/set', {
      bundle_id: 'com.example.app',
      service: 'photos',
      status: 'limited',
    }).run();
    expect(client.setPermission).toHaveBeenCalledWith('com.example.app', 'photos', 'limited');
    expect(JSON.parse(stdout)).toEqual({
      ok: true,
      instanceId: target.id,
      bundleId: 'com.example.app',
      service: 'photos',
      status: 'limited',
    });
    stdout = '';
    client.getPermission!.mockResolvedValue('denied');
    await command('ios/permission/get', { bundle_id: 'com.example.app', service: 'camera' }).run();
    expect(JSON.parse(stdout)).toEqual({
      instanceId: target.id,
      bundleId: 'com.example.app',
      service: 'camera',
      status: 'denied',
    });
  });
  test('iOS keychain reset, service restarts and orientation identify the instance', async () => {
    await command('ios/keychain/reset').run();
    expect(client.resetKeychain).toHaveBeenCalled();
    expect(JSON.parse(stdout)).toEqual({ ok: true, instanceId: target.id });
    stdout = '';
    const restart = command('ios/restart-services');
    Object.assign(restart, {
      parse: async () => ({
        argv: ['com.apple.SpringBoard', 'com.apple.tccd'],
        args: {},
        flags: { json: true },
      }),
    });
    await restart.run();
    expect(client.restartServices).toHaveBeenCalledWith(['com.apple.SpringBoard', 'com.apple.tccd']);
    expect(JSON.parse(stdout)).toEqual({
      ok: true,
      instanceId: target.id,
      services: ['com.apple.SpringBoard', 'com.apple.tccd'],
    });
    stdout = '';
    await command('ios/set-orientation', { orientation: 'portrait-upside-down' }).run();
    expect(client.setOrientation).toHaveBeenCalledWith('PortraitUpsideDown');
    expect(JSON.parse(stdout)).toEqual({
      ok: true,
      instanceId: target.id,
      orientation: 'portrait-upside-down',
    });
  });
  test.each(['android', 'ios'])('%s key result includes modifiers', async (platform) => {
    await command(`${platform}/press-key`, { key: 'a' }, { modifier: ['shift', 'control'] }).run();
    expect(JSON.parse(stdout)).toEqual({
      ok: true,
      instanceId: target.id,
      key: 'a',
      modifiers: ['shift', 'control'],
    });
  });
  test('Android actions report the actual selector or coordinate target', async () => {
    await command(
      'android/scroll',
      { direction: 'down' },
      { amount: 500, 'resource-id': 'com.example:id/list', enabled: false },
    ).run();
    expect(JSON.parse(stdout)).toEqual({
      ok: true,
      instanceId: target.id,
      direction: 'down',
      amount: 500,
      target: { selector: { resourceId: 'com.example:id/list', enabled: false } },
    });
    stdout = '';
    await command('android/type', { text: 'secret' }, { x: 0, y: 20 }).run();
    expect(JSON.parse(stdout)).toEqual({
      ok: true,
      instanceId: target.id,
      textLength: 6,
      target: { x: 0, y: 20 },
    });
  });
  test.each([true, false])('Android install result identifies its source, local=%s', async (local) => {
    const source = local ? '/tmp/app.apk' : 'https://example.test/app.apk';
    const c = command('android/install', { path_or_url: source });
    jest.spyOn(require('fs'), 'existsSync').mockReturnValue(true);
    c.client.assets.getOrUpload = jest
      .fn()
      .mockResolvedValue({ id: 'asset_test', signedDownloadUrl: 'https://download.test/signed' });
    await c.run();
    expect(JSON.parse(stdout)).toEqual({
      ok: true,
      instanceId: target.id,
      source,
      ...(local ? { assetId: 'asset_test' } : {}),
    });
  });
  test.each(['android', 'ios'])('%s record start and stop have stable responses', async (platform) => {
    await command(`${platform}/record`, { action: 'start' }, { quality: 5 }).run();
    expect(JSON.parse(stdout)).toEqual({
      ok: true,
      instanceId: target.id,
      recording: true,
      recordingId: 'run-1',
      quality: 5,
      persist: false,
    });
    stdout = '';
    await command(
      `${platform}/record`,
      { action: 'stop' },
      { output: '/tmp/contract-recording.mp4', 'presigned-url': 'https://upload.example.test' },
    ).run();
    expect(JSON.parse(stdout)).toEqual({
      ok: true,
      instanceId: target.id,
      recording: false,
      localPath: '/tmp/contract-recording.mp4',
      uploaded: true,
    });
  });
  test('bandwidth preserves zero and omits the unchanged direction', async () => {
    await command('android/set-wifi-bandwidth', {}, { 'down-kbps': 0 }).run();
    expect(JSON.parse(stdout)).toEqual({ ok: true, instanceId: target.id, downKbps: 0 });
  });
});

test.each(['android', 'ios', 'xcode', 'gradle'])('%s delete emits the resource ID', async (platform) => {
  await command(`${platform}/delete`, { id: target.id }).run();
  expect(JSON.parse(stdout)).toEqual({ ok: true, id: target.id });
});

test.each([true, false])('Android create emits the API resource with connect=%s', async (connect) => {
  const c = command('android/create', {}, { connect, daemon: true, open: true, 'hard-timeout': '10m' });
  c.client.androidInstances.create.mockResolvedValue(signedInstance);
  await c.run();
  expect(JSON.parse(stdout)).toEqual({ ...instance, consoleUrl: 'https://console.example.test' });
  expect(openInBrowser).not.toHaveBeenCalled();
  expect(stderr).toBe('');
  expect(startDetached).toHaveBeenCalledTimes(connect ? 1 : 0);
});

test('Android create retains human tunnel instructions without --json', async () => {
  await command('android/create', {}, { json: false, connect: true, daemon: true }).run();
  expect(stdout).toContain('ADB tunnel running in background (PID 11656, log /tmp/connect.log).');
  expect(stdout).toContain(`lim android delete ${instance.metadata.id}`);
});

test('an accidental human log cannot corrupt JSON stdout', async () => {
  const c = command('android/create');
  c.log('diagnostic');
  c.output('another diagnostic');
  c.outputJson(instance);
  expect(JSON.parse(stdout)).toEqual(instance);
  expect(stderr).toContain('diagnostic');
});

test.each(['android', 'ios', 'xcode', 'gradle'])(
  '%s sync emits one final result or NDJSON watch events',
  async (platform) => {
    const data = {
      bytesSent: 123,
      durationMs: 12,
      ...(platform === 'ios' ? { installedBundleId: 'com.example.app' } : {}),
    };
    client.syncApp = client.sync = jest.fn().mockImplementation(async (_path, options) => {
      options.onSyncComplete(data);
      return data;
    });
    await command(`${platform}/sync`, { path: '/tmp/project' }).run();
    expect(JSON.parse(stdout)).toEqual(data);
    stdout = '';
    // The mocked watcher completes immediately after its last update.
    client.syncApp = client.sync = jest.fn().mockImplementation(async (_path, options) => {
      options.onSyncComplete(data);
      options.onSyncComplete({ ...data, bytesSent: 3 });
      return data;
    });
    await command(`${platform}/sync`, { path: '/tmp/project' }, { watch: true }).run();
    expect(
      stdout
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
    ).toEqual([data, { ...data, bytesSent: 3 }]);
  },
);

test('session stop --all emits a single result, including an empty list', async () => {
  await command('session/stop', {}, { all: true }).run();
  expect(JSON.parse(stdout)).toEqual({ stopped: [] });
  stdout = '';
  jest.mocked(daemon.listActiveSessions).mockReturnValue([
    { instanceId: 'ios_one', pid: 11 },
    { instanceId: 'android_two', pid: 12 },
  ]);
  await command('session/stop', {}, { all: true }).run();
  expect(JSON.parse(stdout)).toEqual({ stopped: ['ios_one', 'android_two'] });
  expect(daemon.stopDaemon).toHaveBeenCalledTimes(2);
});

test.each([true, false])('session start reports alreadyRunning=%s', async (running) => {
  jest.mocked(daemon.isDaemonRunning).mockReturnValue(running);
  await command('session/start').run();
  expect(JSON.parse(stdout)).toEqual({ instanceId: target.id, running: true, alreadyRunning: running });
});

test('session stop ambiguity fails without a success result', async () => {
  jest.mocked(daemon.listActiveSessions).mockReturnValue([
    { instanceId: 'ios_one', pid: 11 },
    { instanceId: 'android_two', pid: 12 },
  ]);
  await expect(command('session/stop').run()).rejects.toThrow('Specify --id or --all');
  expect(stdout).toBe('');
});

test('JSON log records escape embedded newlines', () => {
  const c = command('ios/syslog');
  c.outputEvent({ line: 'one\ntwo' });
  c.outputEvent({ line: 'three' });
  expect(
    stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line)),
  ).toEqual([{ line: 'one\ntwo' }, { line: 'three' }]);
});

test.each([0, 7, -1])('remote commands preserve stdout, stderr and exit code %s', async (exitCode) => {
  const out = new EventEmitter();
  const err = new EventEmitter();
  const proc = Object.assign(
    new Promise<any>((resolve) => {
      setImmediate(() => {
        out.emit('data', 'hello');
        err.emit('data', 'warning');
        resolve({ execId: 'exec_test', status: exitCode ? 'FAILED' : 'SUCCEEDED', exitCode });
      });
    }),
    { command: new EventEmitter(), stdout: out, stderr: err },
  );
  const reportError = jest.fn((message: string) => {
    throw new Error(message);
  });
  const result = jest.fn();
  const run = streamBuildCommand(proc as never, 'gradle', reportError, 'Command failed', result);
  if (exitCode) await expect(run).rejects.toMatchObject({ code: 'EEXIT', oclif: { exit: exitCode } });
  else await run;
  expect(result).toHaveBeenCalledWith({
    execId: 'exec_test',
    status: exitCode ? 'FAILED' : 'SUCCEEDED',
    exitCode,
    stdout: 'hello\n',
    stderr: 'warning\n',
  });
  expect(stdout).toBe('');
  expect(reportError).not.toHaveBeenCalled();
});

describe.each([false, true])('foreground build NDJSON with quiet=%s', (quiet) => {
  test.each(['xcode', 'gradle'])(
    '%s streams output before its terminal execution result',
    async (platform) => {
      for (const exitCode of [0, 65, 124]) {
        stdout = '';
        stderr = '';
        const expected = {
          execId: 'exec_test',
          status:
            exitCode === 124 ? 'RUNNING'
            : exitCode ? 'FAILED'
            : 'SUCCEEDED',
          exitCode,
          ...(exitCode === 124 ?
            { timedOut: true, incomplete: { reason: 'stream-lost', message: 'Connection lost' } }
          : exitCode ? {}
          : { signedDownloadUrl: 'https://download.example.test/app' }),
        };
        const cmd = new EventEmitter();
        const commandLine = platform === 'xcode' ? 'xcodebuild -scheme App' : './gradlew assembleDebug';
        const out = new EventEmitter();
        const err = new EventEmitter();
        client.sync = jest.fn().mockResolvedValue({ bytesSent: 100 });
        client.gradlebuild = client.xcodebuild = jest.fn().mockImplementation(() =>
          Object.assign(
            new Promise((resolve) => {
              setImmediate(() => {
                cmd.emit('data', commandLine);
                out.emit('data', 'compiling');
                err.emit('data', 'warning\nwith details');
                out.emit('data', '');
                // Logs must reach the consumer before the execution completes.
                expect(
                  stdout
                    .trim()
                    .split('\n')
                    .map((line) => JSON.parse(line)),
                ).toEqual([
                  { type: 'command', line: commandLine },
                  { type: 'stdout', line: 'compiling' },
                  { type: 'stderr', line: 'warning\nwith details' },
                  { type: 'stdout', line: '' },
                ]);
                resolve(expected);
              });
            }),
            { command: cmd, stdout: out, stderr: err },
          ),
        );
        const c = command(`${platform}/build`, {}, { quiet });
        c.applyBuildCacheToTarget = async () => {};
        if (exitCode)
          await expect(c.run()).rejects.toMatchObject({ code: 'EEXIT', oclif: { exit: exitCode } });
        else await c.run();
        expect(
          stdout
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line)),
        ).toEqual([
          { type: 'command', line: commandLine },
          { type: 'stdout', line: 'compiling' },
          { type: 'stderr', line: 'warning\nwith details' },
          { type: 'stdout', line: '' },
          { type: 'result', instanceId: target.id, ...expected },
        ]);
        expect(stderr).toBe('');
      }
    },
  );
});

test.each(['xcode', 'gradle'])('%s build keeps human output on its original streams', async (platform) => {
  const cmd = new EventEmitter();
  const commandLine = platform === 'xcode' ? 'xcodebuild -scheme App' : './gradlew assembleDebug';
  const out = new EventEmitter();
  const err = new EventEmitter();
  client.sync = jest.fn().mockResolvedValue({ bytesSent: 100 });
  client.gradlebuild = client.xcodebuild = jest.fn(() =>
    Object.assign(
      new Promise((resolve) => {
        setImmediate(() => {
          cmd.emit('data', commandLine);
          out.emit('data', 'compiling');
          err.emit('data', 'warning');
          resolve({ exitCode: 0 });
        });
      }),
      { command: cmd, stdout: out, stderr: err },
    ),
  );
  const c = command(`${platform}/build`, {}, { json: false });
  c.applyBuildCacheToTarget = async () => {};
  c.buildSnapshotTip = async () => '';
  await c.run();
  expect(stdout).toContain(`$ ${commandLine}\ncompiling\n`);
  expect(stdout).toContain('Build succeeded');
  expect(stderr).toBe('warning\n');
});

test.each(['android', 'ios'])('%s detached launch returns an acknowledgement', async (platform) => {
  await command(
    `${platform}/launch-app`,
    { packageName: 'com.example.app', bundleId: 'com.example.app' },
    { detach: true },
  ).run();
  expect(JSON.parse(stdout)).toEqual({
    ok: true,
    instanceId: target.id,
    [platform === 'ios' ? 'bundleId' : 'packageName']: 'com.example.app',
    mode: 'ForegroundIfRunning',
  });
});

test('asset push preserves the API response', async () => {
  const fs = require('fs');
  jest.spyOn(fs, 'existsSync').mockReturnValue(true);
  const c = command('asset/push', { file: '/tmp/app.apk' });
  const asset = { id: 'asset_test', name: 'app.apk', expiresAt: '2026-10-17T10:00:00Z', size: 234 };
  c.client.assets.getOrUpload = jest.fn().mockResolvedValue(asset);
  await c.run();
  expect(JSON.parse(stdout)).toEqual(asset);
});

test('keychain save returns the asset without an encryption key', async () => {
  const c = command('ios/keychain/save');
  const asset = {
    id: 'asset_test',
    name: 'keychain/login.tar.gz',
    signedUploadUrl: 'https://assets.example/upload',
  };
  c.client.assets.list = jest.fn().mockResolvedValue([]);
  c.client.assets.getOrCreate = jest.fn().mockResolvedValue(asset);
  client.saveKeychain = jest.fn().mockResolvedValue(undefined);
  await c.run();
  expect(JSON.parse(stdout)).toEqual(asset);
  expect(client.saveKeychain).toHaveBeenCalledWith({ url: asset.signedUploadUrl });
});

test('tunnel and asset deletion return their IDs', async () => {
  await command('tunnel/delete', { name: 'staging' }).run();
  expect(JSON.parse(stdout)).toEqual({ ok: true, id: 'tunnel_test' });
  stdout = '';
  await command('asset/delete', { id: 'asset_test' }).run();
  expect(JSON.parse(stdout)).toEqual({ ok: true, id: 'asset_test' });
});

test('action failure emits no success acknowledgement', async () => {
  jest.mocked(ensureDaemonSession).mockResolvedValue(false);
  client.tap!.mockRejectedValue(new Error('device disconnected'));
  await expect(command('ios/tap', { x: 1, y: 2 }).run()).rejects.toThrow('device disconnected');
  expect(stdout).toBe('');
});

test.each([false, true])('Android foreground create emits JSON before waiting, rm=%s', async (rm) => {
  const api = require('@limrun/api');
  const signals: Array<() => void> = [];
  const tunnel = { address: { address: '127.0.0.1', port: 5555 }, close: jest.fn() };
  const direct = { startAdbTunnel: jest.fn().mockResolvedValue(tunnel), disconnect: jest.fn() };
  api.createInstanceClient.mockResolvedValue(direct);
  const originalOn = process.on.bind(process);
  jest.spyOn(process, 'on').mockImplementation(((event: string, handler: () => void) => {
    if (event === 'SIGINT') {
      signals.push(handler);
      return process;
    }
    if (event === 'SIGTERM') return process;
    return originalOn(event as never, handler);
  }) as typeof process.on);
  const c = command('android/create', {}, { connect: true, daemon: rm, rm });
  c.client.androidInstances.create.mockResolvedValue(signedInstance);
  const running = c.run();
  for (let i = 0; i < 20 && signals.length < (rm ? 2 : 1); i++) await new Promise(setImmediate);
  expect(JSON.parse(stdout)).toEqual({ ...instance, consoleUrl: 'https://console.example.test' });
  expect(api.createInstanceClient).toHaveBeenCalledWith(expect.objectContaining({ logLevel: 'warn' }));
  signals[signals.length - 1]!();
  await running;
  expect(tunnel.close).toHaveBeenCalledTimes(1);
  expect(direct.disconnect).toHaveBeenCalledTimes(1);
});

test.each(['xcode', 'gradle'])('%s detached builds retain their existing contract', async (platform) => {
  client.sync = jest.fn().mockResolvedValue({ bytesSent: 100 });
  client.gradlebuild = client.xcodebuild = jest.fn().mockReturnValue({ detach: async () => 'exec_test' });
  const c = command(`${platform}/build`, {}, { detach: true });
  c.applyBuildCacheToTarget = async () => {};
  c.consoleBuildUrl = () => 'https://console.example.test/build';
  await c.run();
  expect(JSON.parse(stdout)).toEqual({
    instanceId: target.id,
    execId: 'exec_test',
    consoleUrl: 'https://console.example.test/build',
    logsCommand: `lim ${platform} logs exec_test --id ${target.id}`,
  });
});

test.each(['android/logcat', 'ios/syslog', 'ios/app-log'])(
  '%s frames actual log callbacks as NDJSON',
  async (name) => {
    const stream = Object.assign(new EventEmitter(), { stop: jest.fn() });
    let finishLogcat: (code: number) => void = () => {};
    Object.assign(stream, {
      wait: () =>
        new Promise<number>((resolve) => {
          finishLogcat = resolve;
        }),
    });
    stream.stop.mockImplementation(() => finishLogcat(0));
    client.logcat = client.streamSyslog = client.streamAppLog = jest.fn().mockReturnValue(stream);
    const signals: Array<() => void> = [];
    const originalOn = process.on.bind(process);
    jest.spyOn(process, 'on').mockImplementation(((event: string, listener: () => void) => {
      if (event === 'SIGINT') {
        signals.push(listener);
        return process;
      }
      if (event === 'SIGTERM') return process;
      return originalOn(event as never, listener);
    }) as typeof process.on);
    const run = command(name, { bundleId: 'com.example.app' }, { follow: true }).run();
    for (let i = 0; i < 20 && !signals.length; i++) await new Promise(setImmediate);
    stream.emit('line', 'first\nsecond');
    stream.emit('line', 'third');
    signals[0]!();
    await run;
    expect(
      stdout
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
    ).toEqual([{ line: 'first\nsecond' }, { line: 'third' }]);
  },
);

test('iOS display overrides appear in gesture results', async () => {
  client.tapDisplay = jest.fn();
  await command('ios/tap', { x: 0, y: 20 }, { display: 'inner' }).run();
  expect(JSON.parse(stdout)).toEqual({ ok: true, instanceId: target.id, x: 0, y: 20, display: 'inner' });
  expect(client.tapDisplay).toHaveBeenCalledWith('inner', 0, 20);
});

test('iOS launch reports the effective relaunch mode without echoing environment secrets', async () => {
  await command(
    'ios/launch-app',
    { bundleId: 'com.example.app' },
    { detach: true, env: ['API_TOKEN=secret'] },
  ).run();
  expect(JSON.parse(stdout)).toEqual({
    ok: true,
    instanceId: target.id,
    bundleId: 'com.example.app',
    mode: 'RelaunchIfRunning',
  });
});

test.each(['ios', 'android', 'macos', 'windows', 'chrome'])(
  '%s recording reports requested quality and parsed retention',
  async (platform) => {
    await command(
      `${platform}/record`,
      { action: 'start' },
      {
        quality: 8,
        persist: true,
        'persist-ttl': '24h',
        ...(platform === 'ios' ? { display: 'outer', 'touch-indicators': false, audio: false } : {}),
        ...(platform === 'macos' ? { audio: false } : {}),
      },
    ).run();
    expect(JSON.parse(stdout)).toEqual({
      ok: true,
      instanceId: target.id,
      recording: true,
      recordingId: 'run-1',
      quality: 8,
      persist: true,
      persistTtlSeconds: 86400,
      ...(platform === 'ios' ? { display: 'outer', touchIndicators: false, audio: false } : {}),
      ...(platform === 'macos' ? { audio: false } : {}),
    });
  },
);

test.each(['ios', 'android'])('%s camera results identify playback and clear actions', async (platform) => {
  client.setCameraVideo = jest.fn();
  client.clearCameraVideo = jest.fn();
  jest.spyOn(require('fs'), 'existsSync').mockReturnValue(true);
  await command(`${platform}/camera`, { action: 'play', path: '/tmp/clip.mp4' }, { loop: false }).run();
  expect(JSON.parse(stdout)).toEqual({
    ok: true,
    instanceId: target.id,
    action: 'play',
    localPath: '/tmp/clip.mp4',
    loop: false,
  });
  stdout = '';
  await command(`${platform}/camera`, { action: 'clear' }).run();
  expect(JSON.parse(stdout)).toEqual({ ok: true, instanceId: target.id, action: 'clear' });
});

describe.each(['xcode', 'gradle'])('%s execution failures', (platform) => {
  test.each(['run', 'tools', 'tools/install', 'use'])(
    '%s emits a result and exits without a duplicate CLI error',
    async (name) => {
      for (const timedOut of [false, true]) {
        stdout = '';
        stderr = '';
        const exitCode = timedOut ? 124 : 7;
        const expected = {
          execId: 'exec_failed',
          status: timedOut ? 'RUNNING' : 'FAILED',
          exitCode,
          ...(timedOut ?
            { timedOut: true, incomplete: { reason: 'timeout', message: 'Still running' } }
          : {}),
        };
        client.run = jest.fn(() =>
          Object.assign(Promise.resolve(expected), {
            command: new EventEmitter(),
            stdout: new EventEmitter(),
            stderr: new EventEmitter(),
          }),
        );
        const c = command(`${platform}/${name}`, {}, { 'no-sync': true });
        c.argv = ['--', 'false'];
        c.parse = async () => ({ args: {}, flags: { json: true, 'no-sync': true }, argv: ['node@24'] });
        c.resolveBuildToolClient = async () => ({ target, client });
        await expect(c.run()).rejects.toMatchObject({ code: 'EEXIT', oclif: { exit: exitCode } });
        expect(JSON.parse(stdout)).toEqual({ ...expected, stdout: '', stderr: '' });
        expect(stderr).toBe('');
      }
    },
  );
});

test.each([false, true])('human execution failures retain diagnostics, timedOut=%s', async (timedOut) => {
  const proc = Object.assign(Promise.resolve({ exitCode: timedOut ? 124 : 7, timedOut }), {
    command: new EventEmitter(),
    stdout: new EventEmitter(),
    stderr: new EventEmitter(),
  });
  const reportError = jest.fn((message: string) => {
    throw new Error(message);
  });
  await expect(streamBuildCommand(proc as never, 'gradle', reportError)).rejects.toThrow(
    timedOut ? 'Timed out waiting' : 'Command failed with exit code 7',
  );
  expect(reportError).toHaveBeenCalledWith(expect.any(String), { exit: timedOut ? 124 : 7 });
});

describe.each(['android', 'ios'])('%s foreground launch lifecycle', (platform) => {
  test.each([true, false])('launch precedes exit, exitsDuringLaunch=%s', async (exitsDuringLaunch) => {
    jest.useFakeTimers();
    jest.spyOn(process, 'on').mockReturnValue(process);
    const logStream = Object.assign(new EventEmitter(), { stop: jest.fn() });
    client.streamAppLog = jest.fn().mockReturnValue(logStream);
    client.getConnectionState = jest.fn().mockReturnValue('connected');
    client.onConnectionStateChange = jest.fn();
    const info = { [platform === 'ios' ? 'bundleId' : 'packageName']: 'com.example.app', reason: 'crash' };
    client.launchApp.mockImplementation(async (_app, options) => {
      if (exitsDuringLaunch) options.onExit(['crashed'], info);
      else setTimeout(() => options.onExit(['crashed'], info), 10);
    });
    const run = command(`${platform}/launch-app`, {
      bundleId: 'com.example.app',
      packageName: 'com.example.app',
    }).run();
    await jest.advanceTimersByTimeAsync(1500);
    await run;
    expect(
      stdout
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
    ).toEqual([
      {
        type: 'launched',
        instanceId: target.id,
        [platform === 'ios' ? 'bundleId' : 'packageName']: 'com.example.app',
        mode: 'ForegroundIfRunning',
      },
      { type: 'exit', ...info, ...(platform === 'android' ? { logs: ['crashed'] } : {}) },
    ]);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });
});

test.each([
  ['xcode/detach-simulator', 'detachSimulator'],
  ['xcode/detach-macos', 'detachMacOS'],
  ['gradle/detach-emulator', 'detachEmulator'],
])('%s returns detached status without deleting instances', async (name, method) => {
  client[method!] = jest.fn().mockResolvedValue({ attached: false });
  const cmd = command(name!);
  await cmd.run();
  expect(client[method!]).toHaveBeenCalledTimes(1);
  expect(JSON.parse(stdout)).toEqual({ attached: false });
  expect(cmd.client.xcodeInstances.delete).not.toHaveBeenCalled();
  expect(cmd.client.gradleInstances.delete).not.toHaveBeenCalled();
});

test('xcode attach-macos sends the macOS instance and never prints its token', async () => {
  client.attachMacOS = jest.fn().mockResolvedValue({
    attached: true,
    macos: { apiUrl: 'https://mac.example.test/v1/macos_abc/api', macosInstanceId: 'macos_abc' },
  });
  const c = command('xcode/attach-macos', { macosId: 'macos_abc' });
  c.resolveMacosTarget = () => ({
    id: 'macos_abc',
    type: 'macos',
    apiUrl: 'https://mac.example.test/v1/macos_abc/api',
    token: 'secret',
  });
  await c.run();
  expect(client.attachMacOS).toHaveBeenCalledWith({
    apiUrl: 'https://mac.example.test/v1/macos_abc/api',
    token: 'secret',
  });
  expect(JSON.parse(stdout)).toEqual({
    xcodeInstanceId: target.id,
    macosInstanceId: 'macos_abc',
    attached: true,
    macos: { apiUrl: 'https://mac.example.test/v1/macos_abc/api', macosInstanceId: 'macos_abc' },
  });
  expect(stdout + stderr).not.toContain('secret');
});

describe('xcode test NDJSON', () => {
  const caseEvent = {
    type: 'case',
    testClass: 'AppTests.LoginTests',
    method: 'testValid',
    passed: true,
    durationMs: 3,
  };
  const summary = { type: 'summary', passed: 1, failed: 0, planFinished: true };
  const remoteBundle = { path: '/state/xctest-result-bundles/exec_test.xcresult.zip', sizeBytes: 10 };

  function mockTestRun(
    result: { exitCode: number; status: string; xctest: { cases: unknown[]; summary: unknown } } = {
      exitCode: 0,
      status: 'SUCCEEDED',
      xctest: { cases: [caseEvent], summary, resultBundle: remoteBundle } as never,
    },
  ) {
    client.sync = jest.fn().mockResolvedValue({ bytesSent: 100 });
    client.pullResultBundle = jest.fn().mockResolvedValue(undefined);
    client.xcodebuild = jest.fn().mockImplementation((_settings, options) =>
      Object.assign(
        new Promise((resolve) => {
          setImmediate(() => {
            result.xctest.cases.forEach((c) => options.onXctestEvent(c));
            options.onXctestEvent(result.xctest.summary);
            resolve({ execId: 'exec_test', ...result });
          });
        }),
        { command: new EventEmitter(), stdout: new EventEmitter(), stderr: new EventEmitter() },
      ),
    );
  }

  function testCommand(flags: Record<string, unknown>) {
    const c = command('xcode/test', {}, flags);
    c.resolveSimulatorBackedXcodeTargetOrCreate = async () => target;
    c.applyBuildCacheToTarget = async () => {};
    return c;
  }

  test('ends with the exit code and the downloaded result bundle', async () => {
    mockTestRun();
    await testCommand({ 'result-bundle': 'Tests.xcresult', coverage: true }).run();

    expect(
      stdout
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
    ).toEqual([caseEvent, summary, { exitCode: 0, resultBundle: require('path').resolve('Tests.xcresult') }]);
    expect(client.xcodebuild!.mock.calls[0][0]).toMatchObject({
      action: 'build-for-testing',
      resultBundle: true,
      coverage: true,
    });
    expect(client.pullResultBundle).toHaveBeenCalledWith(remoteBundle.path, 'Tests.xcresult');
  });

  test("a lost download keeps the terminal record and the tests' exit code", async () => {
    mockTestRun({
      exitCode: 1,
      status: 'FAILED',
      xctest: { cases: [], summary, resultBundle: remoteBundle } as never,
    });
    client.pullResultBundle!.mockRejectedValue(new Error('connection reset'));

    await expect(testCommand({ 'result-bundle': 'Tests.xcresult' }).run()).rejects.toMatchObject({
      oclif: { exit: 1 },
    });
    expect(JSON.parse(stdout.trim().split('\n').at(-1)!)).toEqual({ exitCode: 1 });
    expect(stderr).toContain('could not be downloaded: connection reset');
  });

  test('--without-building reruns the built tests without syncing', async () => {
    mockTestRun();
    await testCommand({ 'without-building': true, 'only-testing': ['AppTests/LoginTests'] }).run();

    expect(client.sync).not.toHaveBeenCalled();
    expect(client.xcodebuild!.mock.calls[0][0]).toEqual({
      action: 'test-without-building',
      onlyTesting: ['AppTests/LoginTests'],
    });
    expect(JSON.parse(stdout.trim().split('\n').at(-1)!)).toEqual({ exitCode: 0 });
  });

  test('--without-building keeps the sandbox Xcode over the workspace preference', async () => {
    jest.mocked(loadXcodeVersionPreference).mockReturnValueOnce('27');
    mockTestRun();
    const cmd = testCommand({ 'without-building': true });
    cmd.resolveXcodeClientForWork = jest.fn(async () => client);
    await cmd.run();

    expect(cmd.resolveXcodeClientForWork).toHaveBeenCalledWith(target, undefined);
    expect(client.xcodebuild!.mock.calls[0][0]).toEqual({ action: 'test-without-building' });
  });
});

describe('android perf', () => {
  const NOW = 600_000;
  const sample = (ts: number, bundleId: string, cpuPercent: number) => ({
    ts,
    bundleId,
    pid: 100,
    startedAt: 0,
    cpuPercent,
    footprintBytes: 10,
    peakFootprintBytes: 20,
    threadCount: 3,
  });
  let emit: (sample: unknown) => void;
  let fail: (error: Error) => void;
  let stop: jest.Mock;
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    stop = jest.fn();
    jest.mocked(streamAndroidPerformance).mockImplementation((_connection, handlers) => {
      emit = handlers.onSample as (sample: unknown) => void;
      fail = handlers.onError!;
      return stop;
    });
  });

  // Android runtimes send no replayed event, so the pause after the burst ends the history read.
  test('prints the newest sample of each app once the replay burst ends', async () => {
    const run = command('android/perf').run();
    await jest.advanceTimersByTimeAsync(0);
    emit(sample(NOW - 2000, 'com.example.app', 10));
    emit(sample(NOW - 1000, 'com.example.app', 20));
    await jest.advanceTimersByTimeAsync(700);
    await run;
    expect(JSON.parse(stdout)).toEqual([sample(NOW - 1000, 'com.example.app', 20)]);
    expect(stop).toHaveBeenCalled();
    // Reading samples needs no control WebSocket.
    expect(getAndroidInstanceClient).not.toHaveBeenCalled();
  });

  test('explains a 404 from an instance whose runtime predates performance', async () => {
    const run = command('android/perf').run();
    await jest.advanceTimersByTimeAsync(0);
    fail(new SessionStreamRejectedError('session stream answered HTTP 404', 404));
    await expect(run).rejects.toThrow('runtime from before app performance');
    expect(stdout).toBe('');
  });

  test('reports a 404 from a terminated instance as ended', async () => {
    const c = command('android/perf');
    // Get serves a deleted instance's record with its final state rather than a 404.
    c.client.androidInstances.get.mockResolvedValue({
      ...instance,
      status: { ...instance.status, state: 'terminated' },
    });
    const run = c.run();
    await jest.advanceTimersByTimeAsync(0);
    fail(new SessionStreamRejectedError('session stream answered HTTP 404', 404));
    await expect(run).rejects.toThrow(`Instance ${target.id} has ended`);
  });

  describe('--battery', () => {
    const battery = (ts: number, drawMilliamps: number, usedMilliampHours: number) => ({
      ts,
      startedAt: NOW - 120_000,
      device: 'Pixel 7',
      capacityMilliampHours: 4356,
      drawMilliamps,
      usedMilliampHours,
      usedPercent: (usedMilliampHours / 4356) * 100,
      parts: { screen: drawMilliamps - 48.9, idle: 48.9 },
    });
    beforeEach(() => {
      jest.mocked(streamAndroidBatteryEstimate).mockImplementation((_connection, handlers) => {
        emit = handlers.onSample as (sample: unknown) => void;
        fail = handlers.onError!;
        return stop;
      });
    });

    test('reports the battery the replayed samples used, and the total since the start', async () => {
      const run = command('android/perf', {}, { battery: true }).run();
      await jest.advanceTimersByTimeAsync(0);
      emit(battery(NOW - 2000, 360, 11.8));
      emit(battery(NOW - 1000, 360, 11.9));
      emit(battery(NOW, 720, 12.1));
      await jest.advanceTimersByTimeAsync(700);
      await run;
      expect(JSON.parse(stdout)).toEqual({
        device: 'Pixel 7',
        capacityMilliampHours: 4356,
        seconds: 3,
        // Two seconds at 360 mA and one at 720 mA.
        usedMilliampHours: 0.4,
        usedPercent: 0.009,
        drawMilliamps: 480,
        percentPerHour: 11,
        parts: { screen: 431.1, idle: 48.9 },
        sinceStart: { seconds: 120, usedMilliampHours: 12.1, usedPercent: (12.1 / 4356) * 100 },
      });
      expect(stop).toHaveBeenCalled();
      // Apps are not listed, so the performance stream stays closed.
      expect(streamAndroidPerformance).not.toHaveBeenCalled();
    });

    test('explains a 404 from an instance whose image has no battery estimate', async () => {
      const run = command('android/perf', {}, { battery: true }).run();
      await jest.advanceTimersByTimeAsync(0);
      fail(new SessionStreamRejectedError('session stream answered HTTP 404', 404));
      await expect(run).rejects.toThrow('has no battery estimate');
      expect(stdout).toBe('');
    });
  });
});

describe('ios perf', () => {
  const NOW = 600_000;
  const sample = (ts: number, bundleId: string, cpuPercent: number) => ({
    ts,
    bundleId,
    pid: 100,
    startedAt: 0,
    cpuPercent,
    footprintBytes: 10,
    peakFootprintBytes: 20,
    threadCount: 3,
  });
  let emit: (sample: unknown) => void;
  let replayed: () => void;
  let fail: (error: Error) => void;
  let stop: jest.Mock;
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    stop = jest.fn();
    jest.mocked(streamIosPerformance).mockImplementation((_connection, handlers) => {
      emit = handlers.onSample as (sample: unknown) => void;
      replayed = handlers.onReplayed!;
      fail = handlers.onError!;
      return stop;
    });
  });
  const lines = () =>
    stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));

  test('prints the newest sample of each app once the replay burst ends', async () => {
    const run = command('ios/perf').run();
    await jest.advanceTimersByTimeAsync(0);
    emit(sample(NOW - 2000, 'com.example.app', 10));
    emit(sample(NOW - 2000, 'com.example.other', 5));
    // A pause shorter than the replay gap keeps the replay open.
    await jest.advanceTimersByTimeAsync(600);
    emit(sample(NOW - 1000, 'com.example.app', 20));
    await jest.advanceTimersByTimeAsync(5000);
    await run;
    expect(JSON.parse(stdout)).toEqual([
      sample(NOW - 1000, 'com.example.app', 20),
      sample(NOW - 2000, 'com.example.other', 5),
    ]);
    expect(stop).toHaveBeenCalled();
    // Reading samples needs no control WebSocket.
    expect(getIosInstanceClient).not.toHaveBeenCalled();
  });

  test('ends the history read when the instance says its replay is done', async () => {
    const run = command('ios/perf').run();
    await jest.advanceTimersByTimeAsync(0);
    emit(sample(NOW - 1000, 'com.example.app', 10));
    replayed();
    await jest.advanceTimersByTimeAsync(0);
    await run;
    expect(JSON.parse(stdout)).toEqual([sample(NOW - 1000, 'com.example.app', 10)]);
    expect(stop).toHaveBeenCalled();
  });

  test('explains a 404 from an instance whose runtime predates performance', async () => {
    const run = command('ios/perf').run();
    await jest.advanceTimersByTimeAsync(0);
    fail(new SessionStreamRejectedError('session stream answered HTTP 404', 404));
    await expect(run).rejects.toThrow('runtime from before app performance');
    expect(stdout).toBe('');
  });

  test('reports a 404 from a deleted instance as the API does', async () => {
    const gone = new Error('instance not found');
    const c = command('ios/perf');
    jest.mocked(c.client.iosInstances.get).mockRejectedValueOnce(gone);
    const run = c.run();
    await jest.advanceTimersByTimeAsync(0);
    fail(new SessionStreamRejectedError('session stream answered HTTP 404', 404));
    await expect(run).rejects.toBe(gone);
  });

  test('reports a 404 from a terminated instance as ended', async () => {
    const c = command('ios/perf');
    c.client.iosInstances.get.mockResolvedValue({
      ...instance,
      status: { ...instance.status, state: 'terminated' },
    });
    const run = c.run();
    await jest.advanceTimersByTimeAsync(0);
    fail(new SessionStreamRejectedError('session stream answered HTTP 404', 404));
    await expect(run).rejects.toThrow(`Instance ${target.id} has ended`);
  });

  // Runtimes without the replayed event keep streaming once a second, so the pause that ends the
  // replay must be shorter than that or the read never ends while an app runs.
  test('ends the history read on a pause even while an app reports every second', async () => {
    const run = command('ios/perf').run();
    await jest.advanceTimersByTimeAsync(0);
    emit(sample(NOW - 1000, 'com.example.app', 10));
    for (let tick = 0; tick < 3; tick++) {
      await jest.advanceTimersByTimeAsync(1000);
      emit(sample(NOW + tick * 1000, 'com.example.app', 20));
    }
    await run;
    expect(JSON.parse(stdout)).toEqual([sample(NOW - 1000, 'com.example.app', 10)]);
  });

  test('prints an empty array when no app reports', async () => {
    const run = command('ios/perf').run();
    await jest.advanceTimersByTimeAsync(5000);
    await run;
    expect(JSON.parse(stdout)).toEqual([]);
  });

  test('--since prints each summary with the samples of its window', async () => {
    const run = command('ios/perf', {}, { since: '2s' }).run();
    await jest.advanceTimersByTimeAsync(0);
    for (const age of [3000, 1000, 500]) emit(sample(NOW - age, 'com.example.app', age / 100));
    await jest.advanceTimersByTimeAsync(700);
    await run;
    expect(JSON.parse(stdout)).toEqual([
      expect.objectContaining({
        bundleId: 'com.example.app',
        cpuPercent: { average: 7.5, max: 10 },
        series: [sample(NOW - 1000, 'com.example.app', 10), sample(NOW - 500, 'com.example.app', 5)],
      }),
    ]);
  });

  describe('--follow', () => {
    let signals: Array<() => void>;
    beforeEach(() => {
      signals = [];
      jest.spyOn(process, 'once').mockImplementation(((event: string, listener: () => void) => {
        if (event === 'SIGINT') signals.push(listener);
        return process;
      }) as typeof process.once);
    });

    test('frames current samples as NDJSON and skips older history', async () => {
      const run = command('ios/perf', {}, { follow: true }).run();
      await jest.advanceTimersByTimeAsync(0);
      emit(sample(NOW - 60_000, 'com.example.app', 10));
      emit(sample(NOW - 1000, 'com.example.app', 20));
      await jest.advanceTimersByTimeAsync(700);
      emit(sample(NOW + 1000, 'com.example.app', 30));
      signals[0]!();
      await run;
      expect(lines()).toEqual([
        sample(NOW - 1000, 'com.example.app', 20),
        sample(NOW + 1000, 'com.example.app', 30),
      ]);
      expect(stop).toHaveBeenCalled();
    });

    test('prints every sample after the replayed event', async () => {
      const run = command('ios/perf', {}, { follow: true }).run();
      await jest.advanceTimersByTimeAsync(0);
      emit(sample(NOW - 60_000, 'com.example.app', 10));
      replayed();
      emit(sample(NOW - 30_000, 'com.example.app', 20));
      signals[0]!();
      await run;
      expect(lines()).toEqual([sample(NOW - 30_000, 'com.example.app', 20)]);
      expect(stop).toHaveBeenCalled();
    });

    test('fails when the stream is given up on', async () => {
      const run = command('ios/perf', {}, { follow: true }).run();
      await jest.advanceTimersByTimeAsync(0);
      fail(new Error('stream lost'));
      await expect(run).rejects.toThrow('stream lost');
      expect(stdout).toBe('');
    });
  });
});

const signedInstance = {
  ...instance,
  status: { ...instance.status, signedStreamUrl: 'https://console.example.test/signedStream#token=secret' },
};

test.each(['android', 'ios', 'xcode', 'gradle'])(
  '%s create omits signed links from JSON without changing the cached resource',
  async (platform) => {
    const c = command(`${platform}/create`);
    c.client[`${platform}Instances`].create.mockResolvedValue(signedInstance);
    await c.run();
    expect(JSON.parse(stdout)).toEqual({
      ...instance,
      consoleUrl:
        platform === 'gradle' ? 'https://console.example.test/builds' : 'https://console.example.test',
    });
    expect(registerCreatedInstance).toHaveBeenCalledWith(signedInstance);
    expect(signedInstance.status.signedStreamUrl).toContain('token=secret');
  },
);

test.each(['android', 'ios', 'xcode'])(
  '%s create opens only the console link where auto-open is supported',
  async (platform) => {
    const c = command(`${platform}/create`, {}, { json: false, open: true });
    c.client[`${platform}Instances`].create.mockResolvedValue(signedInstance);
    c.signedStreamUrl = () => signedInstance.status.signedStreamUrl;
    await c.run();
    expect(stdout).toContain('Console URL: https://console.example.test');
    expect(stdout + stderr).not.toContain('signedStream');
    expect(stdout + stderr).not.toContain('token=secret');
    if (platform === 'xcode') expect(openInBrowser).not.toHaveBeenCalled();
    else expect(openInBrowser).toHaveBeenCalledWith('https://console.example.test');
  },
);

test.each([
  ['ios', 'xcode', 'xcode'],
  ['xcode', 'ios', 'simulator'],
])('%s create omits signed links from its attached %s instance', async (platform, flag, field) => {
  const c = command(`${platform}/create`, {}, { [flag]: true });
  c.client.iosInstances.create.mockResolvedValue(signedInstance);
  c.client.xcodeInstances.createClient = jest.fn().mockResolvedValue({
    attachSimulator: jest.fn().mockResolvedValue({ alreadyAttached: false }),
  });
  await c.run();
  const result = JSON.parse(stdout);
  expect(result.status).toEqual(instance.status);
  expect(result[field].status).toEqual(instance.status);
  expect(result.consoleUrl).toBe('https://console.example.test');
  expect(result[field].consoleUrl).toBe('https://console.example.test');
  expect(result.attach).toMatchObject({ alreadyAttached: false });
  expect(stdout + stderr).not.toContain('token=secret');
});

test.each(['android', 'ios'])('%s create respects --no-open, --quiet, and --json', async (platform) => {
  for (const flags of [
    { json: false, open: false },
    { json: false, open: true, quiet: true },
    { json: true, open: true },
  ]) {
    await command(`${platform}/create`, {}, flags).run();
  }
  expect(openInBrowser).not.toHaveBeenCalled();
});

describe('android perf-memory and perf-heap', () => {
  const connection = { apiUrl: target.apiUrl, token: target.token };
  const memory = {
    bundleId: 'com.example.app',
    pid: 7,
    footprintBytes: 10,
    peakFootprintBytes: 12,
    openActivities: 1,
    report: '** MEMINFO in pid 7 **\n',
  };

  test('perf-memory prints the SDK result', async () => {
    jest.mocked(reportAndroidMemory).mockResolvedValue(memory);
    await command('android/perf-memory', {}, {}).run();
    expect(JSON.parse(stdout)).toEqual(memory);
    expect(reportAndroidMemory).toHaveBeenCalledWith(connection, { bundleId: undefined });
    expect(getAndroidInstanceClient).not.toHaveBeenCalled();
  });

  test('perf-heap prints where it saved the dump and its size', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'perf-heap-'));
    const localPath = path.join(folder, 'leak.hprof');
    jest.mocked(dumpAndroidHeap).mockImplementation(async (_connection, file) => {
      fs.writeFileSync(file, 'JAVA');
    });
    try {
      await command('android/perf-heap', {}, { app: 'com.example.app', output: localPath }).run();
    } finally {
      fs.rmSync(folder, { recursive: true });
    }
    expect(JSON.parse(stdout)).toEqual({ localPath, bytes: 4 });
    expect(dumpAndroidHeap).toHaveBeenCalledWith(connection, localPath, { bundleId: 'com.example.app' });
  });

  test.each([
    ['android/perf-memory', reportAndroidMemory, {}, 'runtime from before memory reports'],
    ['android/perf-heap', dumpAndroidHeap, { output: 'heap.hprof' }, 'runtime from before heap dumps'],
  ] as const)('%s explains a 404 from an older runtime', async (name, call, flags, message) => {
    jest.mocked(call).mockRejectedValue(new AppProfilingUnavailableError());
    await expect(command(name, {}, flags).run()).rejects.toThrow(message);
    expect(stdout).toBe('');
  });
});

describe('ios perf-stacks and perf-memory', () => {
  const stacks = { bundleId: 'com.example.app', pid: 7, durationSeconds: 10, report: 'Call graph:\n' };
  const memory = {
    bundleId: 'com.example.app',
    pid: 7,
    footprintBytes: 10,
    peakFootprintBytes: 12,
    leakCount: 2,
    leakedBytes: 1808,
    leaks: 'Process 7: 2 leaks for 1808 total leaked bytes.\n',
    heap: 'COUNT BYTES\n',
    regions: 'Physical footprint: 10\n',
  };
  const connection = { apiUrl: target.apiUrl, token: target.token };
  beforeEach(() => {
    jest.mocked(sampleIosStacks).mockResolvedValue(stacks);
    jest.mocked(reportIosMemory).mockResolvedValue(memory);
  });

  test('print the SDK result for the app and duration asked for', async () => {
    await command('ios/perf-stacks', {}, { app: 'com.example.app', duration: '10s' }).run();
    expect(JSON.parse(stdout)).toEqual(stacks);
    expect(sampleIosStacks).toHaveBeenCalledWith(connection, {
      bundleId: 'com.example.app',
      durationSeconds: 10,
    });

    stdout = '';
    await command('ios/perf-memory', {}, {}).run();
    expect(JSON.parse(stdout)).toEqual(memory);
    // Without --app the instance picks the app launched last.
    expect(reportIosMemory).toHaveBeenCalledWith(connection, { bundleId: undefined });
    // Profiling is plain HTTP, so neither command opens the control WebSocket.
    expect(getIosInstanceClient).not.toHaveBeenCalled();
  });

  test.each(['31s', '10', '1m'])(
    'refuse duration %s before calling the instance, naming what works',
    async (duration) => {
      await expect(command('ios/perf-stacks', {}, { duration }).run()).rejects.toThrow(
        '--duration must be a duration like 5s or 10s, at most 30s.',
      );
      expect(sampleIosStacks).not.toHaveBeenCalled();
    },
  );

  const profilers = [
    ['ios/perf-stacks', sampleIosStacks, { duration: '5s' }, 'runtime from before stack samples'],
    ['ios/perf-memory', reportIosMemory, {}, 'runtime from before memory reports'],
  ] as const;

  test.each(profilers)(
    '%s explains a 404 from an instance whose runtime predates it',
    async (name, call, flags, message) => {
      jest.mocked(call).mockRejectedValue(new Ios.AppProfilingUnavailableError());
      await expect(command(name, {}, flags).run()).rejects.toThrow(message);
      expect(stdout).toBe('');
    },
  );

  test.each(['terminating', 'terminated'])(
    'report a 404 from a %s instance as gone, not as an older runtime',
    async (state) => {
      jest.mocked(sampleIosStacks).mockRejectedValue(new Ios.AppProfilingUnavailableError());
      const cmd = command('ios/perf-stacks', {}, { duration: '5s' });
      // Get serves a deleted instance's record with its final state rather than a 404.
      cmd.client.iosInstances.get.mockResolvedValue({ ...instance, status: { ...instance.status, state } });
      await expect(cmd.run()).rejects.toThrow(`Instance ${target.id} has ended`);
    },
  );

  test.each(profilers)(
    '%s takes a 404 from a target pinned without an API record as an older runtime',
    async (name, call, flags, message) => {
      jest.mocked(call).mockRejectedValue(new Ios.AppProfilingUnavailableError());
      const cmd = command(name, {}, flags);
      cmd.resolveIosInstance = () => ({
        ...target,
        id: syntheticInstanceId('ios', target.apiUrl),
        type: 'ios',
      });
      await expect(cmd.run()).rejects.toThrow(message);
      expect(cmd.client.iosInstances.get).not.toHaveBeenCalled();
    },
  );
});

test.each(['xcode', 'gradle'])('%s build returns hints separately from SDK log events', async (platform) => {
  const raw = 'ERR_PNPM_MISSING_TARBALL_INTEGRITY';
  const result = { execId: 'exec_test', status: 'FAILED', exitCode: 1 };
  const commandStream = new EventEmitter();
  const out = new EventEmitter();
  const err = new EventEmitter();
  client.sync = jest.fn().mockResolvedValue({ bytesSent: 100 });
  client.gradlebuild = client.xcodebuild = jest.fn(() =>
    Object.assign(
      new Promise((resolve) =>
        setImmediate(() => {
          commandStream.emit('data', 'pnpm install');
          err.emit('data', raw);
          resolve(result);
        }),
      ),
      { command: commandStream, stdout: out, stderr: err },
    ),
  );
  const c = command(`${platform}/build`);
  c.applyBuildCacheToTarget = async () => {};
  await expect(c.run()).rejects.toMatchObject({ code: 'EEXIT', oclif: { exit: 1 } });
  expect(
    stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line)),
  ).toEqual([
    { type: 'command', line: 'pnpm install' },
    { type: 'stderr', line: raw },
    {
      type: 'result',
      instanceId: target.id,
      ...result,
      hints: [expect.stringContaining(`lim ${platform} use pnpm@<version>`)],
    },
  ]);
  expect(result).toEqual({ execId: 'exec_test', status: 'FAILED', exitCode: 1 });
  expect(stderr).toBe('');
});
