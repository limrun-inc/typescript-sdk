import prompts from 'prompts';
import { fetchAppleAccountSession, listAppleTeams } from '@limrun/apple-auth';
import { appStoreConnectProviderId, withAppleSession } from './apple-session';
import { connectAppleSession, signInAppleSession, type AppleSessionConnection } from './apple-session-daemon';

jest.mock('prompts', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@limrun/apple-auth', () => ({ listAppleTeams: jest.fn(), fetchAppleAccountSession: jest.fn() }));
jest.mock('./apple-session-daemon', () => ({
  appleSessionAddress: () => ({ listen: '/tmp/apple.sock', running: ['/tmp/apple.sock'] }),
  connectAppleSession: jest.fn(),
  prepareAppleSessionAddress: jest.fn(),
  signInAppleSession: jest.fn(),
}));
const tty = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
const flags = { account: 'user@example.com', 'registry-endpoint': 'https://registry.example.test' };
const store = {} as Parameters<typeof withAppleSession>[1];
const relayToken = jest.fn(async () => 'token');
const close = jest.fn();
const end = jest.fn();

function connection(account = 'user@example.com'): AppleSessionConnection {
  return {
    status: async () => ({ account, expiresAt: Date.now() + 60_000 }),
    relay: { request: jest.fn() },
    close,
    end,
  } as unknown as AppleSessionConnection;
}

beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
  jest
    .mocked(prompts)
    .mockResolvedValueOnce({ password: 'private-password' })
    .mockResolvedValueOnce({ code: '123456' });
  // No session is running; signing in starts one.
  jest.mocked(connectAppleSession).mockResolvedValueOnce(undefined).mockResolvedValue(connection());
  jest.mocked(signInAppleSession).mockImplementation(async (input) => {
    expect(await input.verificationCode()).toBe('123456');
    return { expiresAt: Date.now() + 60_000 };
  });
  jest.mocked(listAppleTeams).mockResolvedValue([{ teamId: 'TEAM', providerId: '123' }]);
});
afterAll(() => {
  if (tty) Object.defineProperty(process.stdin, 'isTTY', tty);
  else Reflect.deleteProperty(process.stdin, 'isTTY');
});
test('signs in through the session daemon and disconnects after a failed operation', async () => {
  const action = jest.fn(async (context) => {
    expect(context.team.teamId).toBe('TEAM');
    throw new Error('mutation failed');
  });
  await expect(withAppleSession(relayToken, store, flags, action)).rejects.toThrow('mutation failed');
  expect(action).toHaveBeenCalledTimes(1);
  expect(signInAppleSession).toHaveBeenCalledWith(
    expect.objectContaining({
      account: 'user@example.com',
      password: 'private-password',
      token: 'token',
      address: { listen: '/tmp/apple.sock', running: ['/tmp/apple.sock'] },
    }),
  );
  expect(close).toHaveBeenCalledTimes(1);
  // Disconnecting leaves the session running for the next command.
  expect(end).not.toHaveBeenCalled();
});
test('reuses a running session without prompting or minting a relay token', async () => {
  jest.mocked(connectAppleSession).mockReset().mockResolvedValue(connection());
  Object.defineProperty(process.stdin, 'isTTY', { value: false, configurable: true });
  const result = await withAppleSession(
    relayToken,
    store,
    { 'registry-endpoint': 'x' },
    async ({ team }) => team,
  );
  expect(result).toEqual({ teamId: 'TEAM', providerId: '123' });
  expect(prompts).not.toHaveBeenCalled();
  expect(relayToken).not.toHaveBeenCalled();
  expect(signInAppleSession).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledTimes(1);
});
test('signs in again when --account names another Apple Account', async () => {
  jest
    .mocked(connectAppleSession)
    .mockReset()
    .mockResolvedValueOnce(connection('other@example.com'))
    .mockResolvedValue(connection());
  await withAppleSession(relayToken, store, flags, async () => {}, false);
  expect(signInAppleSession).toHaveBeenCalledTimes(1);
});
test('matches --account regardless of case', async () => {
  jest.mocked(connectAppleSession).mockReset().mockResolvedValue(connection('User@Example.com'));
  await withAppleSession(relayToken, store, flags, async () => {}, false);
  expect(signInAppleSession).not.toHaveBeenCalled();
});
test('rejects an unavailable team and disconnects', async () => {
  const action = jest.fn();
  await expect(withAppleSession(relayToken, store, { ...flags, 'team-id': 'WRONG' }, action)).rejects.toThrow(
    'not available',
  );
  expect(action).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalled();
});
test('team listing does not force team selection', async () => {
  await withAppleSession(relayToken, store, flags, async () => [], false);
  expect(listAppleTeams).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalled();
});
test('requires a terminal before requesting a password', async () => {
  Object.defineProperty(process.stdin, 'isTTY', { value: false, configurable: true });
  await expect(withAppleSession(relayToken, store, flags, jest.fn())).rejects.toThrow('interactive terminal');
  expect(prompts).not.toHaveBeenCalled();
  expect(signInAppleSession).not.toHaveBeenCalled();
});
test('asks for --team-id instead of prompting without a terminal', async () => {
  jest.mocked(connectAppleSession).mockReset().mockResolvedValue(connection());
  jest.mocked(listAppleTeams).mockResolvedValue([{ teamId: 'A' }, { teamId: 'B' }]);
  Object.defineProperty(process.stdin, 'isTTY', { value: false, configurable: true });
  await expect(withAppleSession(relayToken, store, flags, jest.fn())).rejects.toThrow('--team-id');
  expect(prompts).not.toHaveBeenCalled();
});

describe('App Store Connect provider for a team', () => {
  const relay = {} as never;
  const providers = (availableProviders: unknown[]) =>
    jest
      .mocked(fetchAppleAccountSession)
      .mockResolvedValue({ status: 200, statusText: 'OK', body: { availableProviders } });

  test('uses the provider ID the team already carries', async () => {
    expect(await appStoreConnectProviderId(relay, { teamId: 'T', providerId: '7' })).toBe('7');
    expect(fetchAppleAccountSession).not.toHaveBeenCalled();
  });

  test('matches the provider named like the team', async () => {
    providers([
      { providerId: 128893988, name: 'Limrun, Inc.' },
      { providerId: 126597724, name: 'MUHAMMED MUVAFFAK ONUS' },
    ]);
    expect(await appStoreConnectProviderId(relay, { teamId: '4374L65X94', name: 'Limrun, Inc.' })).toBe(
      '128893988',
    );
    expect(
      await appStoreConnectProviderId(relay, { teamId: 'VMBY3VYW4U', name: ' muhammed  muvaffak onus ' }),
    ).toBe('126597724');
  });

  test('uses the only provider whatever its name', async () => {
    providers([{ providerId: 42, name: 'Someone else' }]);
    expect(await appStoreConnectProviderId(relay, { teamId: 'T', name: 'Team' })).toBe('42');
  });

  test('names the providers when none matches', async () => {
    providers([
      { providerId: 1, name: 'A' },
      { providerId: 2, name: 'B' },
    ]);
    await expect(appStoreConnectProviderId(relay, { teamId: 'T', name: 'C' })).rejects.toThrow(
      'Could not match team T (C) to an App Store Connect provider. Providers on this Apple Account: A, B.',
    );
  });
});
