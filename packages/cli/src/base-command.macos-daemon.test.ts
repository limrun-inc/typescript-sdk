import { type TokenSource } from '@limrun/api';
import { BaseCommand } from './base-command';
import { ensureDaemonSession, sendSessionCommand } from './lib/instance-client-factory';
import { saveInstanceCache } from './lib/config';

jest.mock('./lib/instance-client-factory', () => ({
  ...jest.requireActual('./lib/instance-client-factory'),
  ensureDaemonSession: jest.fn(async () => true),
  sendSessionCommand: jest.fn(),
}));

jest.mock('./lib/config', () => ({ ...jest.requireActual('./lib/config'), saveInstanceCache: jest.fn() }));

const MACOS = { id: 'macos_usea_01m02anjqredzr42pcn8s8jx90', type: 'macos' as const };

class TestCommand extends BaseCommand {
  async run(): Promise<void> {}
  drag(direct: () => Promise<string>) {
    return this.runMacosCommand(undefined, 'drag', [], direct);
  }
}

function setup() {
  const command = new TestCommand([], {} as never);
  const client = {};
  Object.assign(command, {
    resolveMacosTarget: () => MACOS,
    connectDesktopClient: jest.fn(async () => client),
  });
  return command;
}

test('a daemon that does not know the command is bypassed for a direct connection', async () => {
  jest.mocked(sendSessionCommand).mockRejectedValue(new Error('Unknown command: drag'));
  const direct = jest.fn(async () => 'dragged');
  await expect(setup().drag(direct)).resolves.toEqual({ id: MACOS.id, result: 'dragged' });
  expect(direct).toHaveBeenCalled();
  expect(ensureDaemonSession).toHaveBeenCalledWith(MACOS);
});

test("the instance's own failure through the daemon is reported, not retried directly", async () => {
  jest.mocked(sendSessionCommand).mockRejectedValue(new Error('the drag failed'));
  const direct = jest.fn(async () => 'dragged');
  await expect(setup().drag(direct)).rejects.toThrow('the drag failed');
  expect(direct).not.toHaveBeenCalled();
});

test('credentials fetched for a direct connection are kept, so the next command can start the daemon', async () => {
  jest.mocked(ensureDaemonSession).mockResolvedValueOnce(false);
  const command = new TestCommand([], {} as never);
  const status = { apiUrl: 'https://node.example/api', token: 'lim_st_token' };
  const macosInstances = {
    get: jest.fn(async () => ({ status })),
    createClient: jest.fn(async (_: { apiUrl: string; token: TokenSource }) => ({ disconnect: jest.fn() })),
  };
  Object.assign(command, { resolveMacosTarget: () => MACOS });
  Object.defineProperty(command, 'client', { value: { macosInstances } });
  await command.drag(async () => 'dragged');
  expect(saveInstanceCache).toHaveBeenCalledWith(MACOS.id, status);
  const { apiUrl, token } = macosInstances.createClient.mock.calls[0]![0];
  expect({ apiUrl, token: await token() }).toEqual(status);
});
