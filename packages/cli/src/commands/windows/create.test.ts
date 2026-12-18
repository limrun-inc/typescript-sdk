import WindowsCreate from './create';
import { WindowsSnapshotUnavailableError } from '@limrun/api';

jest.mock('../../lib/browser', () => ({ openInBrowser: jest.fn().mockResolvedValue(true) }));

jest.mock('../../lib/config', () => ({
  ...jest.requireActual('../../lib/config'),
  registerCreatedInstance: jest.fn(),
}));

// A valid key, 32 bytes in standard base64.
const key = Buffer.alloc(32, 7).toString('base64');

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
  const output = jest.fn();
  const warn = jest.fn();
  const command = Object.assign(Object.create(WindowsCreate.prototype), {
    parse: async () => ({ args: {}, flags: { open: false, ...flags } }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    consoleStreamUrl: () => 'https://console.example/stream/windows_test',
    info,
    warn,
    output,
    shouldSuppressInfo: () => false,
  });
  Object.defineProperty(command, 'client', { value: { windowsInstances: { create, createClient } } });
  return { command, create, createClient, guest, info, output, warn };
}

test('--snapshot-key grants the asset permissions, records the key and restores once the instance is ready', async () => {
  const { command, create, guest, info } = setup({
    'snapshot-key': 'my-pc',
    'snapshot-exclude-paths': '~\\**\\node_modules',
    'snapshot-encryption-key': key,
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
        // The exclusions and the encryption key go only to the instance.
        snapshot: { key: 'my-pc' },
      },
    }),
  );
  expect(guest.restoreSnapshot).toHaveBeenCalledWith(
    expect.objectContaining({ key: 'my-pc', excludePaths: ['~\\**\\node_modules'], encryptionKey: key }),
  );
  expect(info).toHaveBeenCalledWith(expect.stringMatching(/^Disk snapshot: restored my-pc in \d+s\.$/));
  expect(guest.disconnect).toHaveBeenCalled();
});

test('keeps an instance whose image keeps no snapshots, with a warning', async () => {
  const { command, guest, output, warn } = setup({ 'snapshot-key': 'my-pc' });
  guest.restoreSnapshot.mockRejectedValue(new WindowsSnapshotUnavailableError());
  await command.run();
  expect(warn).toHaveBeenCalledWith(
    'Disk snapshot: This Windows instance takes no disk snapshot requests: its image keeps no snapshots, or the instance is gone. Nothing is restored.',
  );
  expect(output).toHaveBeenCalledWith('Created Windows instance: windows_test');
  expect(guest.disconnect).toHaveBeenCalled();
});

test('fails on a restore that may still run, naming the instance to delete', async () => {
  const { command, guest } = setup({ 'snapshot-key': 'my-pc' });
  guest.restoreSnapshot.mockRejectedValue(new Error('Timed out after 2100s waiting for the restore'));
  await expect(command.run()).rejects.toThrow('Delete it with: lim windows delete windows_test');
  expect(guest.disconnect).toHaveBeenCalled();
});

test('refuses a malformed encryption key before creating anything', async () => {
  const { command, create } = setup({ 'snapshot-key': 'my-pc', 'snapshot-encryption-key': 'not-a-key' });
  await expect(command.run()).rejects.toThrow(
    '--snapshot-encryption-key must be 32 bytes in standard base64',
  );
  expect(create).not.toHaveBeenCalled();
});

test('ignores an encryption key from the environment when no snapshot is asked for', async () => {
  const { command, create, createClient } = setup({ 'snapshot-encryption-key': 'a2V5' });
  await command.run();
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ spec: { role: { permissions: [] } } }));
  expect(createClient).not.toHaveBeenCalled();
});

test('creates no guest client without a snapshot', async () => {
  const { command, create, createClient } = setup({});
  await command.run();
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ spec: { role: { permissions: [] } } }));
  expect(createClient).not.toHaveBeenCalled();
});
