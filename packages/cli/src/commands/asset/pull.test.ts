import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AssetPull from './pull';

const assetId = 'asset_01h455vb4pex5vsknk084sn02q';

function setup(args: Record<string, unknown>, flags: Record<string, unknown>, client: unknown) {
  const output = jest.fn();
  const command = Object.assign(Object.create(AssetPull.prototype), {
    parse: async () => ({ args, flags }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    shouldSuppressInfo: () => true,
    info: jest.fn(),
    outputResult: output,
    error: (message: string) => {
      throw new Error(message);
    },
  });
  Object.defineProperty(command, 'client', { value: client });
  return { command, output };
}

describe('asset pull', () => {
  let directory: string;
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-asset-pull-'));
    fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('asset bytes'));
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  test('looks up names containing underscores instead of treating them as IDs', async () => {
    const client = {
      assets: {
        get: jest.fn(),
        list: jest.fn().mockResolvedValue([
          {
            id: assetId,
            name: 'my_app.apk',
            signedDownloadUrl: 'https://download.example/app',
          },
        ]),
      },
    };
    const { command, output } = setup(
      { id_or_name: 'my_app.apk' },
      { output: directory, name: undefined },
      client,
    );

    await command.run();

    expect(client.assets.get).not.toHaveBeenCalled();
    expect(client.assets.list).toHaveBeenCalledWith({
      nameFilter: 'my_app.apk',
      includeDownloadUrl: true,
    });
    expect(fs.readFileSync(path.join(directory, 'my_app.apk'), 'utf8')).toBe('asset bytes');
    expect(output).toHaveBeenCalledWith(
      { localPath: path.join(directory, 'my_app.apk'), bytes: 'asset bytes'.length },
      `Saved to ${path.join(directory, 'my_app.apk')}`,
    );
  });

  test('fetches a real asset ID directly and honors explicit --name', async () => {
    const client = {
      assets: {
        get: jest.fn().mockResolvedValue({
          id: assetId,
          name: 'builds/app.ipa',
          signedDownloadUrl: 'https://download.example/app',
        }),
        list: jest.fn(),
      },
    };
    const byId = setup({ id_or_name: assetId }, { output: directory, name: undefined }, client);
    await byId.command.run();
    expect(client.assets.get).toHaveBeenCalledWith(assetId, { includeDownloadUrl: true });
    expect(fs.existsSync(path.join(directory, 'app.ipa'))).toBe(true);

    client.assets.list.mockResolvedValue([
      { id: assetId, name: 'other_name.apk', signedDownloadUrl: 'https://download.example/other' },
    ]);
    const byName = setup({ id_or_name: assetId }, { output: directory, name: 'other_name.apk' }, client);
    await byName.command.run();
    expect(client.assets.list).toHaveBeenCalledWith({
      nameFilter: 'other_name.apk',
      includeDownloadUrl: true,
    });
    expect(fs.existsSync(path.join(directory, 'other_name.apk'))).toBe(true);
  });

  test('keeps a traversal-like asset name inside the output directory', async () => {
    const client = {
      assets: {
        get: jest.fn().mockResolvedValue({
          id: assetId,
          name: '../../escape.txt',
          signedDownloadUrl: 'https://download.example/app',
        }),
        list: jest.fn(),
      },
    };
    const outDir = path.join(directory, 'out');
    const { command } = setup({ id_or_name: assetId }, { output: outDir, name: undefined }, client);

    await command.run();
    expect(fs.readFileSync(path.join(outDir, 'escape.txt'), 'utf8')).toBe('asset bytes');
    expect(fs.existsSync(path.join(directory, 'escape.txt'))).toBe(false);
  });

  test('refuses an asset name with no usable local filename', async () => {
    const client = {
      assets: {
        get: jest.fn().mockResolvedValue({
          id: assetId,
          name: '..',
          signedDownloadUrl: 'https://download.example/app',
        }),
        list: jest.fn(),
      },
    };
    const outDir = path.join(directory, 'out');
    const { command } = setup({ id_or_name: assetId }, { output: outDir, name: undefined }, client);

    await expect(command.run()).rejects.toThrow('cannot be saved as a local file');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test('keeps the earlier file when the download breaks off', async () => {
    const client = {
      assets: {
        get: jest.fn().mockResolvedValue({
          id: assetId,
          name: 'app.ipa',
          signedDownloadUrl: 'https://download.example/app',
        }),
      },
    };
    fs.writeFileSync(path.join(directory, 'app.ipa'), 'earlier build');
    let sent = false;
    const body = new ReadableStream({
      pull(controller) {
        if (sent) return controller.error(new Error('connection lost'));
        sent = true;
        controller.enqueue(Buffer.from('half'));
      },
    });
    fetchSpy.mockResolvedValue(new Response(body));
    const { command, output } = setup({ id_or_name: assetId }, { output: directory }, client);

    await expect(command.run()).rejects.toThrow('connection lost');

    expect(fs.readdirSync(directory)).toEqual(['app.ipa']);
    expect(fs.readFileSync(path.join(directory, 'app.ipa'), 'utf8')).toBe('earlier build');
    expect(output).not.toHaveBeenCalled();
  });

  test('replaces the file behind a symlink and keeps its permissions', async () => {
    const client = {
      assets: {
        get: jest.fn().mockResolvedValue({
          id: assetId,
          name: 'tool',
          signedDownloadUrl: 'https://download.example/tool',
        }),
      },
    };
    const target = path.join(directory, 'tool-1.0');
    fs.writeFileSync(target, 'earlier build');
    fs.chmodSync(target, 0o755);
    fs.symlinkSync(target, path.join(directory, 'tool'));
    const { command } = setup({ id_or_name: assetId }, { output: directory }, client);

    await command.run();

    expect(fs.lstatSync(path.join(directory, 'tool')).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(target, 'utf8')).toBe('asset bytes');
    expect(fs.statSync(target).mode & 0o777).toBe(0o755);
  });
});
