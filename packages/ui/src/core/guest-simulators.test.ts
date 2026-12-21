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

test('frames a simulator in the frame of its shape', () => {
  const { onChange } = watch();
  const frames: [type: string, deviceModel: string | undefined, framed?: boolean][] = [
    ['iPhone-16-Pro', undefined],
    ['iPhone-17-Pro-Max', undefined],
    ['iPhone-SE-3rd-generation', 'iphone-se'],
    ['iPhone-17e', 'iphone-17e'],
    ['iPhone-14', 'iphone-17e'],
    ['iPhone-14-Pro', undefined],
    ['iPhone-12-mini', 'iphone-17e'],
    ['iPhone-XS-Max', 'iphone-17e'],
    ['iPad-Pro-11-inch-M5-12GB', 'ipad'],
    ['iPad-Pro--11-inch---2nd-generation-', 'ipad'],
    ['iPad-Air--4th-generation-', 'ipad'],
    ['iPad-Air-5th-generation', 'ipad'],
    ['iPad-Air-13-inch-M4', 'ipad-pro-13'],
    ['iPad-Pro--12-9-inch---4th-generation-', 'ipad-pro-13'],
    ['iPad-Pro--12-9-inch---2nd-generation-', undefined, false],
    ['iPad-mini-A20-Pro', 'ipad-mini'],
    ['iPad-mini-6th-generation', 'ipad-mini'],
    ['iPad-9th-generation', 'ipad-home-button'],
    ['iPad-mini--5th-generation-', 'ipad-home-button'],
    ['Apple-Watch-Series-11-42mm', 'watch'],
    ['Apple-Watch-SE-3-44mm', 'watch-se'],
    ['Apple-Watch-Ultra-3-49mm', 'watch-ultra'],
    ['Apple-TV-4K-4th-generation-4K', undefined, false],
  ];
  FakeSocket.sockets[0]!.receive({
    type: 'simulatorsChanged',
    simulators: frames.map(([type]) => ({
      ...iphone,
      deviceType: `com.apple.CoreSimulator.SimDeviceType.${type}`,
    })),
  });
  const simulators: GuestSimulator[] = onChange.mock.calls[0]![0];
  expect(
    simulators.map(({ deviceType, deviceModel, framed }) => [
      deviceType.split('.').pop(),
      deviceModel,
      framed,
    ]),
  ).toEqual(frames.map(([type, deviceModel, framed = true]) => [type, deviceModel, framed]));
});
