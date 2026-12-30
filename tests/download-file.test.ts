import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { downloadFileToLocalPath } from '../src/internal/download-file';

describe('downloadFileToLocalPath', () => {
  let directory: string;
  let server: http.Server;
  let baseUrl: string;
  let attempts = 0;
  let stalledClosed: () => void;

  beforeEach(async () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'limrun-download-test-'));
    attempts = 0;
    server = http.createServer((req, res) => {
      attempts++;
      if (req.url === '/broken') {
        res.writeHead(200, { 'content-length': '20' });
        res.write('partial');
        setTimeout(() => res.destroy(), 20);
      } else if (req.url === '/stalled') {
        res.writeHead(200);
        res.write('partial');
        res.on('close', () => stalledClosed());
      } else if (req.url === '/missing') {
        res.writeHead(404);
        res.end('not found');
      } else if (req.url === '/retry' && attempts === 1) {
        res.writeHead(503);
        res.end('busy');
      } else {
        res.writeHead(200, { 'content-length': '3' });
        res.end('new');
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(directory, { recursive: true, force: true });
  });

  test('keeps an existing destination intact and removes the partial file when the stream breaks', async () => {
    const destination = path.join(directory, 'recording.mp4');
    fs.writeFileSync(destination, 'previous');
    await expect(downloadFileToLocalPath(`${baseUrl}/broken`, 'token', destination)).rejects.toThrow();
    expect(fs.readFileSync(destination, 'utf8')).toBe('previous');
    expect(fs.readdirSync(directory)).toEqual(['recording.mp4']);
  });

  test('creates no destination file when a new download fails partway through', async () => {
    const destination = path.join(directory, 'new-file.bin');
    await expect(downloadFileToLocalPath(`${baseUrl}/broken`, 'token', destination)).rejects.toThrow();
    expect(fs.existsSync(destination)).toBe(false);
    expect(fs.readdirSync(directory)).toEqual([]);
  });

  test('replaces the destination only after the whole download succeeded', async () => {
    const destination = path.join(directory, 'recording.mp4');
    fs.writeFileSync(destination, 'previous');
    const progress: Array<[number, number]> = [];
    await downloadFileToLocalPath(`${baseUrl}/ok`, 'token', destination, (done, total) =>
      progress.push([done, total]),
    );
    expect(fs.readFileSync(destination, 'utf8')).toBe('new');
    expect(fs.readdirSync(directory)).toEqual(['recording.mp4']);
    expect(progress[progress.length - 1]).toEqual([3, 3]);
  });

  const posixTest = process.platform === 'win32' ? test.skip : test;
  posixTest('keeps the permissions of the file it replaces, and the symlink pointing at it', async () => {
    const file = path.join(directory, 'recording.mp4');
    const link = path.join(directory, 'latest.mp4');
    fs.writeFileSync(file, 'previous');
    fs.chmodSync(file, 0o600);
    fs.symlinkSync(file, link);
    await downloadFileToLocalPath(`${baseUrl}/ok`, 'token', link);
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).toBe('new');
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  });

  posixTest('refuses to replace a read-only file', async () => {
    const file = path.join(directory, 'recording.mp4');
    fs.writeFileSync(file, 'previous', { mode: 0o444 });
    await expect(downloadFileToLocalPath(`${baseUrl}/ok`, 'token', file)).rejects.toMatchObject({
      code: 'EACCES',
    });
    expect(fs.readFileSync(file, 'utf8')).toBe('previous');
  });

  posixTest('creates the file a symlink points at', async () => {
    const link = path.join(directory, 'latest.mp4');
    fs.symlinkSync('recording.mp4', link);
    await downloadFileToLocalPath(`${baseUrl}/ok`, 'token', link);
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(path.join(directory, 'recording.mp4'), 'utf8')).toBe('new');
  });

  test('ends the connection when the file cannot be created', async () => {
    const closed = new Promise<void>((resolve) => (stalledClosed = resolve));
    await expect(
      downloadFileToLocalPath(`${baseUrl}/stalled`, 'token', path.join(directory, 'a\0b')),
    ).rejects.toThrow();
    await closed;
  });

  posixTest('writes to a device instead of replacing it', async () => {
    await downloadFileToLocalPath(`${baseUrl}/ok`, 'token', '/dev/null');
    expect(fs.statSync('/dev/null').isCharacterDevice()).toBe(true);
  });

  test('retries a 5xx response and still replaces the destination', async () => {
    const destination = path.join(directory, 'retried.bin');
    fs.writeFileSync(destination, 'previous');
    await downloadFileToLocalPath(`${baseUrl}/retry`, 'token', destination);
    expect(fs.readFileSync(destination, 'utf8')).toBe('new');
    expect(attempts).toBe(2);
    expect(fs.readdirSync(directory)).toEqual(['retried.bin']);
  });

  test('reports a missing remote file without touching the destination', async () => {
    const destination = path.join(directory, 'missing.bin');
    await expect(downloadFileToLocalPath(`${baseUrl}/missing`, 'token', destination)).rejects.toThrow(
      '404 not found',
    );
    expect(fs.existsSync(destination)).toBe(false);
    expect(fs.readdirSync(directory)).toEqual([]);
  });
});
