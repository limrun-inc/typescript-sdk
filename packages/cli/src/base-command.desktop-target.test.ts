import { BaseCommand } from './base-command';
import { envInstanceTarget } from './lib/set-instance';
import { loadLastChromeInstance, loadLastMacosInstance, loadLastWindowsInstance } from './lib/config';

jest.mock('./lib/config', () => ({
  ...jest.requireActual('./lib/config'),
  loadLastMacosInstance: jest.fn(() => null),
  loadLastWindowsInstance: jest.fn(() => null),
  loadLastChromeInstance: jest.fn(() => null),
}));
jest.mock('./lib/set-instance', () => ({ envInstanceTarget: jest.fn(() => null) }));

const MACOS = { id: 'macos_usea_01m02anjqredzr42pcn8s8jx90', type: 'macos' as const };
const WINDOWS = { id: 'windows_usea_01m02anjqredzr42pcn8s8jx90', type: 'windows' as const };
const CHROME = { id: 'chrome_usea_01m02anjqredzr42pcn8s8jx90', type: 'chrome' as const };

class TestCommand extends BaseCommand {
  async run(): Promise<void> {}
  resolve(platform: 'macos' | 'windows' | 'chrome', id?: string) {
    return this.resolvePlatformTarget(platform, id);
  }
}

const command = () => new TestCommand([], {} as never);

beforeEach(() => {
  jest.mocked(loadLastMacosInstance).mockReturnValue(MACOS);
  jest.mocked(loadLastWindowsInstance).mockReturnValue(WINDOWS);
  jest.mocked(loadLastChromeInstance).mockReturnValue(CHROME);
});

test.each([
  ['macos', WINDOWS.id, 'Expected a macOS instance'],
  ['windows', MACOS.id, 'Expected a Windows instance'],
  ['chrome', WINDOWS.id, 'Expected a Chrome instance'],
] as const)('a %s command refuses an instance ID of the other platform', (platform, id, message) => {
  expect(() => command().resolve(platform, id)).toThrow(`${message}, got ${id}`);
});

test.each([
  ['macos', MACOS],
  ['windows', WINDOWS],
  ['chrome', CHROME],
] as const)('a %s command without an ID targets the last instance of its own platform', (platform, last) => {
  expect(command().resolve(platform)).toBe(last);
});

test.each([
  ['macos', 'macOS'],
  ['windows', 'Windows'],
  ['chrome', 'Chrome'],
] as const)('a %s command with nothing remembered says how to create one', (platform, label) => {
  jest.mocked(loadLastMacosInstance).mockReturnValue(null);
  jest.mocked(loadLastWindowsInstance).mockReturnValue(null);
  jest.mocked(loadLastChromeInstance).mockReturnValue(null);
  expect(() => command().resolve(platform)).toThrow(
    new RegExp(`no recent ${label} instance found[^]*lim ${platform} create`),
  );
});

test('a chrome command takes the instance LIM_CHROME_INSTANCE_URL and LIM_CHROME_INSTANCE_TOKEN pin', () => {
  const pinned = { ...CHROME, apiUrl: 'https://node.example/v1/chrome', token: 'lim_st_pinned' };
  jest
    .mocked(envInstanceTarget)
    .mockImplementation(((type: string) => (type === 'chrome' ? pinned : null)) as never);
  try {
    expect(command().resolve('chrome')).toBe(pinned);
    // Named by its ID, the pinned instance keeps its URL and token, so no API key is needed.
    expect(command().resolve('chrome', CHROME.id)).toBe(pinned);
  } finally {
    jest.mocked(envInstanceTarget).mockReturnValue(null);
  }
});
