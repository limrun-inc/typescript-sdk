import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import WindowsInstall from './install';

// tarEntries lists a tar.gz's entry names as a Windows guest's tar sees them; macOS's tar hides the
// ._ entries it adds for extended attributes.
function tarEntries(archive: Buffer): string[] {
  const tar = zlib.gunzipSync(archive);
  const names: string[] = [];
  for (let at = 0; at + 512 <= tar.length && tar[at] !== 0; ) {
    const size = parseInt(
      tar
        .toString('ascii', at + 124, at + 136)
        .replace(/\0.*$/, '')
        .trim() || '0',
      8,
    );
    const type = String.fromCharCode(tar[at + 156]!);
    // pax headers describe the entry after them.
    if (type !== 'x' && type !== 'g') names.push(tar.toString('utf8', at, at + 100).replace(/\0.*$/, ''));
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return names;
}

function setup(args: Record<string, unknown>, flags: Record<string, unknown>) {
  const client = { installApp: jest.fn().mockResolvedValue({ bundleId: 'C:\\Program Files\\App\\app.exe' }) };
  const resolveWindowsClient = jest.fn(async () => ({ id: 'windows_test', client }));
  const list = jest
    .fn()
    .mockResolvedValue([
      { name: 'preview/pr-1-windows', signedDownloadUrl: 'https://storage.example/app.zip', md5: 'abc' },
    ]);
  const getOrUpload = jest.fn(async ({ name }: { name: string; path: string }) => ({
    name,
    signedDownloadUrl: `https://storage.example/${name}`,
    md5: 'def',
  }));
  const command = Object.assign(Object.create(WindowsInstall.prototype), {
    parse: async () => ({ args, flags }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveWindowsClient,
    outputResult: jest.fn(),
    info: jest.fn(),
    error: (message: string) => {
      throw new Error(message);
    },
  }) as { run(): Promise<void> };
  Object.defineProperty(command, 'client', { value: { assets: { list, getOrUpload } } });
  return { command, client, list, getOrUpload, resolveWindowsClient };
}

test('installs from an installer URL as given', async () => {
  const { command, client } = setup({ path_or_url: 'https://example.com/App.msi' }, {});
  await command.run();
  expect(client.installApp).toHaveBeenCalledWith('https://example.com/App.msi', {});
});

test('installs a named asset from its signed URL, so the instance needs no read grant', async () => {
  const { command, client, list } = setup(
    {},
    { 'asset-name': 'preview/pr-1-windows', 'launch-mode': 'ForegroundIfRunning' },
  );
  await command.run();
  expect(list).toHaveBeenCalledWith(
    expect.objectContaining({ nameFilter: 'preview/pr-1-windows', includeDownloadUrl: true }),
  );
  expect(client.installApp).toHaveBeenCalledWith('https://storage.example/app.zip', {
    md5: 'abc',
    launchMode: 'ForegroundIfRunning',
  });
});

test('uploads a local app folder as an archive and installs it from the asset', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-windows-install-'));
  try {
    const folder = path.join(dir, 'MyApp');
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, 'MyApp.exe'), 'MZ');
    // macOS gives files such attributes, such as com.apple.provenance, and its tar packs each as a ._ file.
    if (process.platform === 'darwin')
      execFileSync('xattr', ['-w', 'com.example.test', '1', path.join(folder, 'MyApp.exe')]);
    const { command, client, getOrUpload } = setup({ path_or_url: folder }, {});
    let archived: string[] = [];
    getOrUpload.mockImplementationOnce(async ({ name, path: upload }: { name: string; path: string }) => {
      archived = tarEntries(fs.readFileSync(upload)).sort();
      return { name, signedDownloadUrl: `https://storage.example/${name}`, md5: 'def' };
    });
    await command.run();
    expect(getOrUpload).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'MyApp', path: expect.stringMatching(/MyApp\.tar\.gz$/) }),
    );
    // No ._ files for extended attributes, which a Windows guest would unpack as files.
    expect(archived).toEqual(['MyApp/', 'MyApp/MyApp.exe']);
    expect(client.installApp).toHaveBeenCalledWith('https://storage.example/MyApp', { md5: 'def' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('refuses both a path and an asset name before reaching the instance', async () => {
  const { command, resolveWindowsClient } = setup({ path_or_url: './App.msi' }, { 'asset-name': 'x' });
  await expect(command.run()).rejects.toThrow('not both');
  expect(resolveWindowsClient).not.toHaveBeenCalled();
});
