const mockFetch = jest.fn();

jest.mock('../src/internal/proxy-transport', () => ({
  nodeProxyTransport: {
    fetch: (...args: unknown[]) => mockFetch(...args),
    getWebSocketAgent: () => undefined,
  },
}));

jest.mock('ws', () => {
  const { EventEmitter } = require('events');

  class MockWebSocket extends EventEmitter {
    static CONNECTING = 0;
    static OPEN = 1;

    readyState = MockWebSocket.OPEN;

    constructor() {
      super();
      process.nextTick(() => this['emit']('open'));
    }

    send(data: string, callback?: (err?: Error) => void): void {
      const message = JSON.parse(data);
      if (message.type === 'deviceInfo') {
        process.nextTick(() => {
          this['emit'](
            'message',
            Buffer.from(
              JSON.stringify({
                type: 'deviceInfoResult',
                id: message.id,
                udid: 'test-udid',
                screenWidth: 390,
                screenHeight: 844,
                model: 'iphone',
              }),
            ),
          );
        });
      }
      callback?.();
    }

    ping(): void {}

    close(): void {
      this.readyState = 3;
      this['emit']('close');
    }
  }

  return { WebSocket: MockWebSocket };
});

describe('iOS file listing', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('lists an app data-container directory and returns pull-ready paths', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        entries: [
          {
            name: 'video.mov',
            path: 'Documents/video.mov',
            isDirectory: false,
            size: 1234,
          },
        ],
      }),
    });
    const { createInstanceClient } = await import('../src/ios-client');
    const client = await createInstanceClient({
      apiUrl: 'https://example.test/v1/ios_123/api',
      token: 'token',
      logLevel: 'none',
    });

    await expect(
      client.listFiles('Documents', {
        bundleId: 'com.example.app',
        containerType: 'data',
      }),
    ).resolves.toEqual([
      {
        name: 'video.mov',
        path: 'Documents/video.mov',
        isDirectory: false,
        size: 1234,
      },
    ]);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://example.test/v1/ios_123/api/files/list?path=Documents&bundleId=com.example.app&containerType=data',
      {
        method: 'GET',
        headers: { Authorization: 'Bearer token' },
      },
    );

    client.disconnect();
  });

  it('sends a space as %20 and keeps a real plus apart from it', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ entries: [] }),
      arrayBuffer: async () => new ArrayBuffer(0),
    });
    const { createInstanceClient } = await import('../src/ios-client');
    const client = await createInstanceClient({
      apiUrl: 'https://example.test/v1/ios_123/api',
      token: 'token',
      logLevel: 'none',
    });

    await client.listFiles('Library/Application Support');
    await client.pullFile('Library/Application Support/a+b.json');
    expect(mockFetch.mock.calls.map(([url]) => url)).toEqual([
      'https://example.test/v1/ios_123/api/files/list?path=Library%2FApplication%20Support',
      'https://example.test/v1/ios_123/api/files?name=Library%2FApplication%20Support%2Fa%2Bb.json',
    ]);

    client.disconnect();
  });

  it('lists the staging root without a query string', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ entries: [] }),
    });
    const { createInstanceClient } = await import('../src/ios-client');
    const client = await createInstanceClient({
      apiUrl: 'https://example.test/v1/ios_123/api',
      token: 'token',
      logLevel: 'none',
    });

    await expect(client.listFiles()).resolves.toEqual([]);
    expect(mockFetch).toHaveBeenCalledWith('https://example.test/v1/ios_123/api/files/list', {
      method: 'GET',
      headers: { Authorization: 'Bearer token' },
    });

    client.disconnect();
  });

  it('includes the path and server response when listing fails', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 404,
      text: async () => '{"message":"Directory not found: Documents"}',
    });
    const { createInstanceClient } = await import('../src/ios-client');
    const client = await createInstanceClient({
      apiUrl: 'https://example.test/v1/ios_123/api',
      token: 'token',
      logLevel: 'none',
    });

    await expect(client.listFiles('Documents')).rejects.toThrow(
      `Listing of 'Documents' failed: 404 {"message":"Directory not found: Documents"}`,
    );

    client.disconnect();
  });
});

describe('iOS pull', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('asks for a folder as a compressed tar and writes a file it gets', async () => {
    const fs = await import('fs/promises');
    const os = await import('os');
    const path = await import('path');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lim-ios-pull-'));
    mockFetch.mockResolvedValue(
      new Response('photo', { headers: { 'Content-Type': 'application/octet-stream' } }),
    );
    const { createInstanceClient } = await import('../src/ios-client');
    const client = await createInstanceClient({
      apiUrl: 'https://example.test/v1/ios_123/api',
      token: 'token',
      logLevel: 'none',
    });
    try {
      await expect(
        client.pull('Documents/photo.jpg', dir, { bundleId: 'com.example.app', containerType: 'data' }),
      ).resolves.toEqual({ path: path.join(dir, 'photo.jpg'), isDirectory: false });
      expect(await fs.readFile(path.join(dir, 'photo.jpg'), 'utf8')).toBe('photo');
      expect(mockFetch).toHaveBeenCalledWith(
        'https://example.test/v1/ios_123/api/files?name=Documents%2Fphoto.jpg&bundleId=com.example.app&containerType=data&archive=tar' +
          (typeof (require('zlib') as any).createZstdDecompress === 'function' ? '&compression=zstd' : ''),
        { method: 'GET', headers: { Authorization: 'Bearer token' } },
      );
    } finally {
      client.disconnect();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe('iOS push', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('rejects a missing local file without starting an upload', async () => {
    const fs = await import('fs/promises');
    const os = await import('os');
    const path = await import('path');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lim-ios-push-'));
    const missing = path.join(dir, 'missing.txt');
    const { createInstanceClient } = await import('../src/ios-client');
    const client = await createInstanceClient({
      apiUrl: 'https://example.test/v1/ios_123/api',
      token: 'token',
      logLevel: 'none',
    });
    try {
      await expect(client.pushFile(missing, 'Documents/missing.txt')).rejects.toMatchObject({
        code: 'ENOENT',
      });
      expect(mockFetch).not.toHaveBeenCalled();
    } finally {
      client.disconnect();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('uploads a file and returns the remote path', async () => {
    const fs = await import('fs/promises');
    const os = await import('os');
    const path = await import('path');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lim-ios-push-'));
    const local = path.join(dir, 'note.txt');
    await fs.writeFile(local, 'hello');
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ path: 'Documents/note.txt' }),
    });
    const { createInstanceClient } = await import('../src/ios-client');
    const client = await createInstanceClient({
      apiUrl: 'https://example.test/v1/ios_123/api',
      token: 'token',
      logLevel: 'none',
    });
    try {
      await expect(client.pushFile(local, 'Documents/note.txt')).resolves.toBe('Documents/note.txt');
      expect(mockFetch).toHaveBeenCalledWith(
        'https://example.test/v1/ios_123/api/files?name=Documents%2Fnote.txt',
        expect.objectContaining({
          method: 'PUT',
          headers: expect.objectContaining({ 'Content-Length': '5' }),
        }),
      );
    } finally {
      client.disconnect();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
