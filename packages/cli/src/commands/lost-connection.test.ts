import { EventEmitter } from 'events';
import { SessionStreamLostError } from '@limrun/api';
import AndroidAppLog from './android/app-log';
import AndroidConnect from './android/connect';
import AndroidLaunchApp from './android/launch-app';
import ChromeConsoleLog from './chrome/console-log';
import IosAppLog from './ios/app-log';
import IosSyslog from './ios/syslog';
import { getAndroidInstanceClient, getIosInstanceClient } from '../lib/instance-client-factory';
import { InstanceConnectionLostError } from '../lib/instance-connection-lost';

jest.mock('../lib/instance-client-factory');

const client = {
  state: 'connected',
  watchers: [] as Array<(state: string) => void>,
  stream: new EventEmitter(),
  onLogError: (_err: Error): void => {},
  set(state: string) {
    client.state = state;
    client.watchers.forEach((watch) => watch(state));
  },
  getConnectionState: () => client.state,
  onConnectionStateChange: (watch: (state: string) => void) => {
    client.watchers.push(watch);
    return () => (client.watchers = client.watchers.filter((w) => w !== watch));
  },
  disconnect: () => client.set('disconnected'),
  streamSyslog: () => client.stream,
  streamAppLog: () => client.stream,
  startAppLogCapture: async () => {},
  stopAppLogCapture: async () => {},
  streamAppLogCapture: ({ onError }: { onError: (err: Error) => void }) => {
    client.onLogError = onError;
    return () => {};
  },
  startAdbTunnel: async () => ({ address: { address: '127.0.0.1', port: 5555 }, close: () => {} }),
  launchApp: async () => {},
};

const goneError = jest.fn();

/** Starts the command with everything but its connection stubbed, and returns once it waits. */
async function start(command: { prototype: object }, flags: Record<string, unknown> = {}) {
  const run = Object.assign(Object.create(command.prototype), {
    parse: async () => ({ args: { bundleId: 'com.example', packageName: 'com.example' }, flags }),
    setParsedFlags: () => {},
    withAuth: (work: () => Promise<void>) => work(),
    resolveIosInstance: () => ({ id: 'ios_test' }),
    resolveAndroidInstance: () => ({ id: 'android_test' }),
    resolveChromeClient: async () => ({ client }),
    goneError,
    outputResult: () => {},
    logToStderr: () => {},
    info: () => {},
    warn: () => {},
  }).run() as Promise<void>;
  const ended = jest.fn();
  run.then(ended, ended);
  await settle();
  return { run, ended };
}
/** Lets everything run that waits for no timer. */
const settle = async () => {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
};
afterEach(() => jest.useRealTimers());

beforeEach(() => {
  goneError.mockReset();
  client.state = 'connected';
  client.watchers = [];
  client.stream = Object.assign(new EventEmitter(), { stop: () => {} });
  const resolved = { client, disconnect: client.disconnect } as never;
  jest.mocked(getIosInstanceClient).mockResolvedValue(resolved);
  jest.mocked(getAndroidInstanceClient).mockResolvedValue(resolved);
});

test.each([
  ['ios syslog', IosSyslog, () => client.stream.emit('close')],
  ['ios app-log --follow', IosAppLog, () => client.stream.emit('close')],
  ['android app-log --follow', AndroidAppLog, () => client.onLogError(new SessionStreamLostError('gone'))],
  [
    'chrome console-log --follow',
    ChromeConsoleLog,
    () => client.onLogError(new SessionStreamLostError('gone')),
  ],
  ['android launch-app', AndroidLaunchApp, () => client.set('disconnected')],
])('%s ends when its connection is gone for good', async (_, command, lose) => {
  const { run, ended } = await start(command, { follow: true });
  expect(ended).not.toHaveBeenCalled();
  lose();
  // Errors for which withAuth asks why the instance ended.
  const err = await run.catch((e: unknown) => e);
  expect(err instanceof InstanceConnectionLostError || err instanceof SessionStreamLostError).toBe(true);
});

test('android connect ends once its instance has ended, not when only the network is gone', async () => {
  jest.useFakeTimers({ doNotFake: ['setImmediate'] });
  const { run, ended } = await start(AndroidConnect);
  client.set('disconnected');
  client.set('reconnecting');
  await settle();
  expect(goneError).not.toHaveBeenCalled();

  goneError.mockRejectedValueOnce(new Error('no network')).mockResolvedValueOnce(undefined);
  client.set('disconnected');
  await settle();
  await jest.advanceTimersByTimeAsync(60_000);
  expect(goneError).toHaveBeenCalledTimes(2);
  expect(ended).not.toHaveBeenCalled();

  goneError.mockResolvedValueOnce(new Error('ended'));
  await jest.advanceTimersByTimeAsync(60_000);
  await expect(run).rejects.toBeInstanceOf(InstanceConnectionLostError);
});

test('Ctrl-C ends android connect without asking the API about the instance', async () => {
  const { run } = await start(AndroidConnect);
  process.emit('SIGINT');
  await run;
  await settle();
  expect(client.state).toBe('disconnected');
  expect(goneError).not.toHaveBeenCalled();
});
