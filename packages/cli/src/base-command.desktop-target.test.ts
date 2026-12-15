import { BaseCommand } from './base-command';
import { loadLastMacosInstance, loadLastWindowsInstance } from './lib/config';

jest.mock('./lib/config', () => ({
  ...jest.requireActual('./lib/config'),
  loadLastMacosInstance: jest.fn(() => null),
  loadLastWindowsInstance: jest.fn(() => null),
}));
jest.mock('./lib/set-instance', () => ({ envInstanceTarget: jest.fn(() => null) }));

const MACOS = { id: 'macos_usea_01m02anjqredzr42pcn8s8jx90', type: 'macos' as const };
const WINDOWS = { id: 'windows_usea_01m02anjqredzr42pcn8s8jx90', type: 'windows' as const };

class TestCommand extends BaseCommand {
  async run(): Promise<void> {}
  resolve(platform: 'macos' | 'windows', id?: string) {
    return platform === 'macos' ? this.resolveMacosTarget(id) : this.resolveWindowsTarget(id);
  }
}

const command = () => new TestCommand([], {} as never);

beforeEach(() => {
  jest.mocked(loadLastMacosInstance).mockReturnValue(MACOS);
  jest.mocked(loadLastWindowsInstance).mockReturnValue(WINDOWS);
});

test.each([
  ['macos', WINDOWS.id, 'Expected a macOS instance'],
  ['windows', MACOS.id, 'Expected a Windows instance'],
] as const)('a %s command refuses an instance ID of the other platform', (platform, id, message) => {
  expect(() => command().resolve(platform, id)).toThrow(`${message}, got ${id}`);
});

test.each([
  ['macos', MACOS],
  ['windows', WINDOWS],
] as const)('a %s command without an ID targets the last instance of its own platform', (platform, last) => {
  expect(command().resolve(platform)).toBe(last);
});

test.each([
  ['macos', 'macOS'],
  ['windows', 'Windows'],
] as const)('a %s command with nothing remembered says how to create one', (platform, label) => {
  jest.mocked(loadLastMacosInstance).mockReturnValue(null);
  jest.mocked(loadLastWindowsInstance).mockReturnValue(null);
  expect(() => command().resolve(platform)).toThrow(
    new RegExp(`no recent ${label} instance found[^]*lim ${platform} create`),
  );
});
