import fs from 'fs';
import os from 'os';
import path from 'path';
import { nodeProxyTransport } from '@limrun/api/internal/proxy-transport';
import { AppProfilingUnavailableError, Ios, heapDump, memoryReport } from '../src';

const address = { apiUrl: 'https://android.example.test', token: 'test-token' };
const originalFetch = nodeProxyTransport.fetch;
let folder: string;

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'android-profiling-'));
});

afterEach(() => {
  nodeProxyTransport.fetch = originalFetch;
  fs.rmSync(folder, { recursive: true });
});

function answer(status: number, body: string | Uint8Array) {
  const fetch = jest.fn(async (_url: unknown, _init?: unknown) => new Response(body as any, { status }));
  nodeProxyTransport.fetch = fetch as unknown as typeof nodeProxyTransport.fetch;
  return fetch;
}

test('memoryReport posts the app and returns the report', async () => {
  const fetch = answer(200, JSON.stringify({ bundleId: 'com.example.app', pid: 7, openActivities: 1 }));
  await expect(memoryReport({ ...address, bundleId: 'com.example.app' })).resolves.toMatchObject({ pid: 7 });
  expect(fetch).toHaveBeenCalledWith(
    'https://android.example.test/performance/memory',
    expect.objectContaining({
      method: 'POST',
      body: '{"bundleId":"com.example.app"}',
      headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
    }),
  );
});

test('heapDump saves the bytes the instance sends', async () => {
  const bytes = new Uint8Array([0x4a, 0x00, 0xff, 0x0a]);
  const fetch = answer(200, bytes);
  const localPath = path.join(folder, 'new', 'heap.hprof');
  await heapDump(localPath, address);
  expect(fetch.mock.calls[0]![0]).toBe('https://android.example.test/performance/heap');
  expect(new Uint8Array(fs.readFileSync(localPath))).toEqual(bytes);
  if (process.platform !== 'win32') expect(fs.statSync(localPath).mode & 0o777).toBe(0o600);
});

test('a refusal carries the message and status, and leaves an earlier dump alone', async () => {
  answer(422, JSON.stringify({ message: 'com.example.app is not debuggable' }));
  const localPath = path.join(folder, 'heap.hprof');
  fs.writeFileSync(localPath, 'earlier');
  await expect(heapDump(localPath, address)).rejects.toMatchObject({
    message: 'com.example.app is not debuggable',
    status: 422,
  });
  expect(fs.readFileSync(localPath, 'utf8')).toBe('earlier');
});

test('a transfer that breaks leaves an earlier dump alone', async () => {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3]));
    },
    pull(controller) {
      controller.error(new Error('connection reset'));
    },
  });
  answer(200, body as any);
  const localPath = path.join(folder, 'heap.hprof');
  fs.writeFileSync(localPath, 'earlier');
  await expect(heapDump(localPath, address)).rejects.toThrow('connection reset');
  expect(fs.readdirSync(folder)).toEqual(['heap.hprof']);
  expect(fs.readFileSync(localPath, 'utf8')).toBe('earlier');
});

test('a runtime that predates profiling is reported as such on both platforms', async () => {
  answer(404, 'Not found');
  await expect(memoryReport(address)).rejects.toBeInstanceOf(AppProfilingUnavailableError);
  await expect(Ios.memoryReport(address)).rejects.toBeInstanceOf(Ios.AppProfilingUnavailableError);
});
