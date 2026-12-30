import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { isAssetId, localAssetFileName, saveDownload } from '../src/lib/asset-pull';

describe('asset pull resolution', () => {
  const assetId = 'asset_01h455vb4pex5vsknk084sn02q';

  test('tells an asset ID from a name', () => {
    expect(isAssetId(assetId)).toBe(true);
    for (const name of ['my_app.apk', 'release_v2.zip', 'appstore/App', 'asset_ABC']) {
      expect(isAssetId(name)).toBe(false);
    }
  });

  test.each([
    ['releases/app.ipa', 'app.ipa'],
    ['../../escape.txt', 'escape.txt'],
    ['..\\..\\escape.txt', 'escape.txt'],
    ['/etc/passwd', 'passwd'],
    ['C:\\Users\\limrun\\app.apk', 'app.apk'],
  ])('saves %s inside the output directory as %s', (assetName, expected) => {
    expect(localAssetFileName(assetName)).toBe(expected);
  });

  test.each(['', '.', '..', 'releases/..', 'bad\0name'])('refuses unsafe asset name %p', (assetName) => {
    expect(() => localAssetFileName(assetName)).toThrow('cannot be saved as a local file');
  });

  test('refuses a colon on Windows only', () => {
    const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
    try {
      Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
      expect(() => localAssetFileName('app.apk:notes')).toThrow('cannot be saved as a local file');
      expect(localAssetFileName('C:\\builds\\app.apk')).toBe('app.apk');
      Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' });
      expect(localAssetFileName('app.apk:notes')).toBe('app.apk:notes');
    } finally {
      Object.defineProperty(process, 'platform', platform);
    }
  });
});

describe('saving a download', () => {
  let directory: string;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-save-download-'));
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  test('creates the missing file that a symlink points to', async () => {
    fs.mkdirSync(path.join(directory, 'builds'));
    const link = path.join(directory, 'latest.apk');
    fs.symlinkSync(path.join('builds', 'app.apk'), link);

    await saveDownload(Readable.from([Buffer.from('new build')]), link);

    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(path.join(directory, 'builds', 'app.apk'), 'utf8')).toBe('new build');
  });

  test('follows a symlink through the folder above a linked folder', async () => {
    fs.mkdirSync(path.join(directory, 'releases', 'v2'), { recursive: true });
    fs.symlinkSync(path.join('releases', 'v2'), path.join(directory, 'current'));
    const link = path.join(directory, 'latest.apk');
    fs.symlinkSync('current/../app.apk', link);

    for (const build of ['first build', 'second build']) {
      await saveDownload(Readable.from([Buffer.from(build)]), link);
      expect(fs.readFileSync(path.join(directory, 'releases', 'app.apk'), 'utf8')).toBe(build);
    }
    expect(fs.existsSync(path.join(directory, 'app.apk'))).toBe(false);
  });

  test('refuses symlinks that point at each other', async () => {
    const link = path.join(directory, 'app.apk');
    fs.symlinkSync('other', link);
    fs.symlinkSync('app.apk', path.join(directory, 'other'));

    await expect(saveDownload(Readable.from([Buffer.from('new build')]), link)).rejects.toThrow('ELOOP');
  });

  test.each(['SIGINT', 'SIGTERM'] as const)('%s removes the partial download', async (signal) => {
    const file = path.join(directory, 'app.apk');
    fs.writeFileSync(file, 'earlier build');
    const kill = jest.spyOn(process, 'kill').mockReturnValue(true);
    const source = new Readable({ read() {} });
    source.push('half');
    const saving = saveDownload(source, file);
    try {
      expect(fs.readdirSync(directory)).toHaveLength(2);
      process.emit(signal, signal);
      expect(fs.readdirSync(directory)).toEqual(['app.apk']);
      expect(fs.readFileSync(file, 'utf8')).toBe('earlier build');
      expect(kill).toHaveBeenCalledWith(process.pid, signal);
      expect(process.listeners(signal)).toHaveLength(0);
    } finally {
      kill.mockRestore();
      source.destroy(new Error('stopped'));
      await expect(saving).rejects.toThrow('stopped');
    }
  });
});
