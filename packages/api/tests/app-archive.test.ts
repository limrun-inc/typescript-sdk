import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { extractAppArchiveToStablePath, prepareAppBundlePath, watchAppArchive } from '../src/app-archive';

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'limrun-app-archive-test-'));
}

function writeIpa(ipaPath: string, appName: string, files: Record<string, string>): void {
  const root = tempDir();
  const appDir = path.join(root, 'Payload', appName);
  fs.mkdirSync(appDir, { recursive: true });
  for (const [relPath, content] of Object.entries(files)) {
    const filePath = path.join(appDir, relPath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
  }
  fs.rmSync(ipaPath, { force: true });
  execFileSync('zip', ['-qry', ipaPath, 'Payload'], { cwd: root });
}

function writeZip(root: string, zipPath: string, args: string[]): void {
  fs.rmSync(zipPath, { force: true });
  execFileSync('zip', ['-qry', zipPath, ...args], { cwd: root });
}

describe('app archive preparation', () => {
  test('returns app directories unchanged', async () => {
    const appDir = path.join(tempDir(), 'Example.app');
    fs.mkdirSync(appDir, { recursive: true });
    fs.writeFileSync(path.join(appDir, 'Info.plist'), 'plist');

    await expect(prepareAppBundlePath(appDir)).resolves.toMatchObject({
      appPath: appDir,
      cacheIdentityPath: appDir,
      isArchive: false,
    });
  });

  test('extracts an IPA to a stable app path derived from the archive path', async () => {
    const work = tempDir();
    const ipaPath = path.join(work, 'TargetName.ipa');
    writeIpa(ipaPath, 'BundleName.app', {
      'Info.plist': 'plist',
      'Resources/data.txt': 'first',
    });

    const first = await extractAppArchiveToStablePath(ipaPath);
    const second = await extractAppArchiveToStablePath(ipaPath);

    expect(first.appPath).toBe(second.appPath);
    expect(path.basename(first.appPath)).toBe('Extracted.app');
    expect(first.cacheIdentityPath).toBe(path.resolve(ipaPath));
    expect(fs.readFileSync(path.join(first.appPath, 'Info.plist'), 'utf8')).toBe('plist');
    expect(fs.readFileSync(path.join(first.appPath, 'Resources', 'data.txt'), 'utf8')).toBe('first');
  });

  test('re-extracting removes files that disappeared from the archive', async () => {
    const work = tempDir();
    const ipaPath = path.join(work, 'Changing.ipa');
    writeIpa(ipaPath, 'Changing.app', {
      'Info.plist': 'plist',
      'stale.txt': 'remove me',
    });
    const first = await extractAppArchiveToStablePath(ipaPath);
    expect(fs.existsSync(path.join(first.appPath, 'stale.txt'))).toBe(true);

    writeIpa(ipaPath, 'Changing.app', {
      'Info.plist': 'plist',
      'fresh.txt': 'new',
    });
    const second = await extractAppArchiveToStablePath(ipaPath);

    expect(second.appPath).toBe(first.appPath);
    expect(fs.existsSync(path.join(second.appPath, 'stale.txt'))).toBe(false);
    expect(fs.readFileSync(path.join(second.appPath, 'fresh.txt'), 'utf8')).toBe('new');
  });

  test('rejects non-zip files', async () => {
    const filePath = path.join(tempDir(), 'not-an-app.txt');
    fs.writeFileSync(filePath, 'hello');

    await expect(prepareAppBundlePath(filePath)).rejects.toThrow(
      /not a valid app bundle directory or ZIP\/IPA archive/,
    );
  });

  test('rejects zips with no Payload app bundle', async () => {
    const work = tempDir();
    fs.writeFileSync(path.join(work, 'file.txt'), 'hello');
    const zipPath = path.join(work, 'bad.ipa');
    writeZip(work, zipPath, ['file.txt']);

    await expect(extractAppArchiveToStablePath(zipPath)).rejects.toThrow(
      /contains no Payload\/\*\.app bundle/,
    );
  });

  test('rejects zips with multiple Payload app bundles', async () => {
    const work = tempDir();
    fs.mkdirSync(path.join(work, 'Payload', 'One.app'), { recursive: true });
    fs.mkdirSync(path.join(work, 'Payload', 'Two.app'), { recursive: true });
    fs.writeFileSync(path.join(work, 'Payload', 'One.app', 'Info.plist'), 'one');
    fs.writeFileSync(path.join(work, 'Payload', 'Two.app', 'Info.plist'), 'two');
    const zipPath = path.join(work, 'bad.ipa');
    writeZip(work, zipPath, ['Payload']);

    await expect(extractAppArchiveToStablePath(zipPath)).rejects.toThrow(
      /more than one Payload\/\*\.app bundle/,
    );
  });

  test('rejects zip-slip entries', async () => {
    const work = tempDir();
    fs.mkdirSync(path.join(work, 'inside'), { recursive: true });
    fs.writeFileSync(path.join(work, 'outside.txt'), 'escape');
    const zipPath = path.join(work, 'evil.ipa');
    writeZip(path.join(work, 'inside'), zipPath, ['../outside.txt']);

    await expect(extractAppArchiveToStablePath(zipPath)).rejects.toThrow(/unsafe path|invalid relative path/);
  });

  test('rejects symlinks that escape the extracted app bundle', async () => {
    const work = tempDir();
    const appDir = path.join(work, 'Payload', 'Evil.app');
    fs.mkdirSync(appDir, { recursive: true });
    fs.writeFileSync(path.join(appDir, 'Info.plist'), 'plist');
    fs.symlinkSync('../../outside.txt', path.join(appDir, 'escape'));
    const zipPath = path.join(work, 'evil.ipa');
    fs.rmSync(zipPath, { force: true });
    execFileSync('zip', ['-qry', '-y', zipPath, 'Payload'], { cwd: work });

    await expect(extractAppArchiveToStablePath(zipPath)).rejects.toThrow(/symlink escapes app bundle/);
  });

  // d/up points at the bundle root, so out leaves the bundle only through it.
  function writeChainedLinks(work: string, zipPath: string, outTarget = 'd/up/..'): void {
    const appDir = path.join(work, 'Payload', 'Evil.app');
    fs.mkdirSync(path.join(appDir, 'd'), { recursive: true });
    fs.writeFileSync(path.join(appDir, 'Info.plist'), 'plist');
    fs.symlinkSync('..', path.join(appDir, 'd', 'up'));
    fs.symlinkSync(outTarget, path.join(appDir, 'out'));
    fs.rmSync(zipPath, { force: true });
    execFileSync('zip', ['-qry', zipPath, 'Payload'], { cwd: work });
  }

  test('refuses a file written through chained symlinks and leaves nothing behind', async () => {
    const work = tempDir();
    const zipPath = path.join(work, 'shared.ipa');
    writeIpa(zipPath, 'Good.app', { 'Info.plist': 'plist' });
    const { appPath } = await extractAppArchiveToStablePath(zipPath);
    writeChainedLinks(work, zipPath);
    // On disk this lands in Payload/; in the archive it is an entry below the out link.
    fs.writeFileSync(path.join(work, 'Payload', 'Evil.app', 'out', 'planted.txt'), 'planted');
    execFileSync('zip', ['-qy', zipPath, 'Payload/Evil.app/out/planted.txt'], { cwd: work });

    await expect(extractAppArchiveToStablePath(zipPath)).rejects.toThrow();

    expect(fs.existsSync(path.join(path.dirname(appPath), 'planted.txt'))).toBe(false);
    expect(fs.existsSync(appPath)).toBe(false);
  });

  test.each(['d/up/..', 'd/up/../missing'])(
    'rejects a symlink to %s, which escapes the app bundle only through another symlink',
    async (outTarget) => {
      const work = tempDir();
      const zipPath = path.join(work, 'evil.ipa');
      writeChainedLinks(work, zipPath, outTarget);

      await expect(extractAppArchiveToStablePath(zipPath)).rejects.toThrow(/symlink escapes app bundle/);
    },
  );

  test('keeps symlinks that stay inside the app bundle', async () => {
    const work = tempDir();
    const framework = path.join(work, 'Payload', 'Linked.app', 'Frameworks', 'Lib.framework');
    fs.mkdirSync(path.join(framework, 'Versions', 'A'), { recursive: true });
    fs.writeFileSync(path.join(work, 'Payload', 'Linked.app', 'Info.plist'), 'plist');
    fs.writeFileSync(path.join(framework, 'Versions', 'A', 'Lib'), 'binary');
    fs.symlinkSync('A', path.join(framework, 'Versions', 'Current'));
    fs.symlinkSync('Versions/Current/Lib', path.join(framework, 'Lib'));
    fs.symlinkSync('missing', path.join(framework, 'Dangling'));
    const locked = path.join(work, 'Payload', 'Linked.app', 'Locked');
    fs.mkdirSync(locked);
    fs.writeFileSync(path.join(locked, 'data'), 'locked');
    fs.symlinkSync('Locked/data', path.join(work, 'Payload', 'Linked.app', 'IntoLocked'));
    const zipPath = path.join(work, 'linked.ipa');
    execFileSync('zip', ['-qry', zipPath, 'Payload'], { cwd: work });
    // Store the directory entry again with a mode that keeps its owner out.
    fs.chmodSync(locked, 0o600);
    execFileSync('zip', ['-qy', zipPath, 'Payload/Linked.app/Locked/'], { cwd: work });
    fs.chmodSync(locked, 0o700);

    const { appPath } = await extractAppArchiveToStablePath(zipPath);

    const extracted = path.join(appPath, 'Frameworks', 'Lib.framework');
    expect(fs.readlinkSync(path.join(extracted, 'Lib'))).toBe('Versions/Current/Lib');
    expect(fs.readFileSync(path.join(extracted, 'Lib'), 'utf8')).toBe('binary');
    expect(fs.readlinkSync(path.join(extracted, 'Dangling'))).toBe('missing');
    expect(fs.readFileSync(path.join(appPath, 'IntoLocked'), 'utf8')).toBe('locked');
  });

  test('archive watcher can be closed', () => {
    const close = jest.fn();
    const watchSpy = jest.spyOn(fs, 'watch').mockImplementation(() => ({ close }) as unknown as fs.FSWatcher);
    const archivePath = path.join(tempDir(), 'WatchMe.ipa');
    fs.writeFileSync(archivePath, 'not used by this test');

    const watcher = watchAppArchive({ archivePath });
    watcher.close();

    expect(watchSpy).toHaveBeenCalledWith(path.dirname(archivePath), expect.any(Function));
    expect(close).toHaveBeenCalled();
    watchSpy.mockRestore();
  });

  test('archive watcher waits for a deleted archive to reappear before extracting', async () => {
    let onChange: ((eventType: string, filename: string) => void) | undefined;
    const watchSpy = jest.spyOn(fs, 'watch').mockImplementation((_path, listener) => {
      onChange = listener as (eventType: string, filename: string) => void;
      return { close: jest.fn() } as unknown as fs.FSWatcher;
    });
    const work = tempDir();
    const ipaPath = path.join(work, 'WatchMe.ipa');
    writeIpa(ipaPath, 'WatchMe.app', { 'Info.plist': 'first' });
    const prepared = await extractAppArchiveToStablePath(ipaPath);
    const onExtracted = jest.fn();

    const watcher = watchAppArchive({ archivePath: ipaPath, onExtracted });
    fs.rmSync(ipaPath);
    onChange?.('rename', path.basename(ipaPath));
    await new Promise((resolve) => setTimeout(resolve, 650));
    writeIpa(ipaPath, 'WatchMe.app', { 'Info.plist': 'second' });
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(fs.readFileSync(path.join(prepared.appPath, 'Info.plist'), 'utf8')).toBe('second');
    expect(onExtracted).toHaveBeenCalledTimes(1);
    watcher.close();
    watchSpy.mockRestore();
  });
});
