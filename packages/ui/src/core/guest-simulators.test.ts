import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { watchGuestSimulators } from './guest-simulators';
import { detectPlatform } from './stream-utils';

class FakeSocket extends EventTarget {
  static sockets: FakeSocket[] = [];
  closed = false;
  constructor(readonly url: string) {
    super();
    FakeSocket.sockets.push(this);
  }
  send() {}
  close() {
    this.closed = true;
  }
  receive(data: unknown) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data) }));
  }
  drop(code = 1006) {
    this.dispatchEvent(new CloseEvent('close', { code }));
  }
}

const iphone = {
  udid: 'A1B2C3D4-0000-4000-8000-000000000001',
  name: 'iPhone 17 Pro',
  deviceType: 'com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro',
  runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-26-2',
  state: 'booted' as const,
  streamable: true,
};

let probeStatus = 200;

beforeEach(() => {
  FakeSocket.sockets = [];
  probeStatus = 200;
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('[]', { status: probeStatus })),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const watch = () => {
  const onChange = vi.fn();
  const onError = vi.fn();
  const stop = watchGuestSimulators({
    apiUrl: 'https://node.example/v1/macos_eu_01h/api/',
    token: 'lim_x',
    onChange,
    onError,
  });
  return { onChange, onError, stop };
};

test('reports each list the instance sends and reconnects after a drop', async () => {
  const { onChange, onError, stop } = watch();
  expect(FakeSocket.sockets[0]!.url).toBe('wss://node.example/v1/macos_eu_01h/api/signaling?token=lim_x');
  FakeSocket.sockets[0]!.receive({ type: 'simulatorsChanged', simulators: [iphone] });
  FakeSocket.sockets[0]!.receive({ type: 'sessionReady' });
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenLastCalledWith([
    {
      ...iphone,
      url: 'wss://node.example/v1/macos_eu_01h/api/simulators/A1B2C3D4-0000-4000-8000-000000000001/signaling',
      apiUrl: 'https://node.example/v1/macos_eu_01h/api/simulators/A1B2C3D4-0000-4000-8000-000000000001',
      framed: true,
    },
  ]);
  expect(detectPlatform(onChange.mock.lastCall![0][0].url)).toBe('ios');

  FakeSocket.sockets[0]!.drop();
  await vi.runAllTimersAsync();
  expect(FakeSocket.sockets).toHaveLength(2);
  FakeSocket.sockets[1]!.receive({ type: 'simulatorsChanged', simulators: [] });
  expect(onChange).toHaveBeenLastCalledWith([]);
  expect(onError).not.toHaveBeenCalled();

  stop();
  expect(FakeSocket.sockets[1]!.closed).toBe(true);
});

test('streams a booted simulator from an instance that does not say', () => {
  const { onChange } = watch();
  const { streamable: _, ...older } = iphone;
  FakeSocket.sockets[0]!.receive({
    type: 'simulatorsChanged',
    simulators: [older, { ...older, udid: 'BOOTING', state: 'booting' }],
  });
  const streamable = onChange.mock.lastCall![0].map((sim: { streamable: boolean }) => sim.streamable);
  expect(streamable).toEqual([true, false]);
});

test('stops when the instance refuses the token', () => {
  const { onError } = watch();
  FakeSocket.sockets[0]!.drop(1008);
  expect(onError).toHaveBeenCalledWith(
    expect.objectContaining({ message: 'the instance refused the token' }),
  );
});

test('stops when the instance is gone', async () => {
  probeStatus = 404;
  const { onError } = watch();
  FakeSocket.sockets[0]!.drop();
  await vi.runAllTimersAsync();
  expect(FakeSocket.sockets).toHaveLength(1);
  expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'the macOS instance is gone' }));
});

test('frames a simulator only in a frame of its shape', () => {
  const { onChange } = watch();
  const types = [
    'iPhone-16-Pro',
    'iPhone-SE-3rd-generation',
    'iPhone-17e',
    'iPhone-17-Pro-Max',
    'iPad-Air-11-inch-M3',
  ];
  FakeSocket.sockets[0]!.receive({
    type: 'simulatorsChanged',
    simulators: types.map((type) => ({
      ...iphone,
      deviceType: `com.apple.CoreSimulator.SimDeviceType.${type}`,
    })),
  });
  const frames = onChange.mock.lastCall![0].map(
    ({ deviceModel, framed }: { deviceModel?: string; framed: boolean }) => ({
      deviceModel,
      framed,
    }),
  );
  expect(frames).toEqual([
    { deviceModel: undefined, framed: true },
    { deviceModel: 'iphone-se', framed: true },
    { deviceModel: 'iphone-17e', framed: true },
    { deviceModel: undefined, framed: false },
    { deviceModel: undefined, framed: false },
  ]);
});
