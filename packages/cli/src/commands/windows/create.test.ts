import WindowsCreate from './create';
import { WindowsSnapshotUnavailableError } from '@limrun/api';

jest.mock('../../lib/browser', () => ({ openInBrowser: jest.fn().mockResolvedValue(true) }));

jest.mock('../../lib/config', () => ({
  ...jest.requireActual('../../lib/config'),
  registerCreatedInstance: jest.fn(),
}));

function setup(flags: Record<string, unknown>) {
  const instance = {
    metadata: { id: 'windows_test', createdAt: '2026-12-14T10:00:00Z' },
    spec: { region: 'eu-central1' },
    status: { state: 'ready', apiUrl: 'https://windows.example/v1/windows_test', token: 't' },
  };
  const create = jest.fn().mockResolvedValue(instance);
  const guest = {
    disconnect: jest.fn(),
    restoreSnapshot: jest.fn().mockResolvedValue({ phase: 'restored', key: 'my-pc' }),
  };
  const createClient = jest.fn().mockResolvedValue(guest);
  const info = jest.fn();
  const warn = jest.fn();
  const command = Object.assign(Object.create(WindowsCreate.prototype), {
    parse: async () => ({ args: {}, flags: { open: false, ...flags } }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    consoleStreamUrl: () => 'https://console.example/stream/windows_test',
    info,
    warn,
    output: jest.fn(),
    shouldSuppressInfo: () => false,
  });
  Object.defineProperty(command, 'client', { value: { windowsInstances: { create, createClient } } });
  return { command, create, createClient, guest, info, warn };
}

test('--snapshot-key grants the asset permissions and restores once the instance is ready', async () => {
  const { command, create, guest, info } = setup({
    'snapshot-key': 'my-pc',
    'snapshot-exclude-paths': '~\\**\\node_modules',
    'snapshot-encryption-key': 'a2V5',
  });
  await command.run();
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      spec: {
        role: {
          permissions: [
            'asset:name/my-pc*:read',
            'asset:name/my-pc:create',
            'asset:name/my-pc:upload',
            'asset:name/my-pc:update',
          ],
        },
      },
    }),
  );
  expect(guest.restoreSnapshot).toHaveBeenCalledWith(
    expect.objectContaining({ key: 'my-pc', excludePaths: ['~\\**\\node_modules'], encryptionKey: 'a2V5' }),
  );
  expect(info).toHaveBeenCalledWith(expect.stringMatching(/^Disk snapshot: restored my-pc in \d+s\.$/));
  expect(guest.disconnect).toHaveBeenCalled();
});

test('keeps an instance whose image keeps no snapshots, with a warning', async () => {
  const { command, guest, warn } = setup({ 'snapshot-key': 'my-pc' });
  guest.restoreSnapshot.mockRejectedValue(new WindowsSnapshotUnavailableError());
  await command.run();
  expect(warn).toHaveBeenCalledWith(
    "Disk snapshot: this instance's image keeps no snapshots, so nothing is restored or saved.",
  );
  expect(guest.disconnect).toHaveBeenCalled();
});

test('creates no guest client without a snapshot', async () => {
  const { command, create, createClient } = setup({});
  await command.run();
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ spec: { role: { permissions: [] } } }));
  expect(createClient).not.toHaveBeenCalled();
});
