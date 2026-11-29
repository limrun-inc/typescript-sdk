// Bundles the SDK the way a web app's bundler does, with each `x.browser.ts` swapped in for `x.ts`
// as the package.json `browser` map does for the built package, then runs it where only web APIs
// exist: no `process`, `Buffer` or `require`. REST calls and the instance clients must work there,
// and Node-only features must fail with a clear error instead of breaking the import.
import * as esbuild from 'esbuild';
import fs from 'fs';
import http from 'http';
import path from 'path';
import vm from 'vm';
import { WebSocketServer, WebSocket as NodeWebSocket } from 'ws';

const srcDir = path.resolve(__dirname, '..', 'src');

const browserSwap: esbuild.Plugin = {
  name: 'browser-swap',
  setup(build) {
    build.onResolve({ filter: /^\./ }, (args) => {
      const target = path.resolve(args.resolveDir, args.path);
      if (!target.startsWith(srcDir)) return undefined;
      const swapped = `${target.replace(/\.js$/, '')}.browser.ts`;
      return fs.existsSync(swapped) ? { path: swapped } : undefined;
    });
  },
};

async function bundleForBrowser(): Promise<string> {
  const result = await esbuild.build({
    stdin: {
      contents: `export * from './index'; export { default } from './index';`,
      resolveDir: srcDir,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    globalName: 'LimrunSDK',
    target: 'es2020',
    plugins: [browserSwap],
    logLevel: 'silent',
  });
  return result.outputFiles[0]!.text;
}

/** A sandbox with the globals a browser page has and none of Node's. */
function browserContext(): vm.Context {
  const g = globalThis as any;
  const context: Record<string, unknown> = {
    console,
    fetch: g.fetch,
    Headers: g.Headers,
    Request: g.Request,
    Response: g.Response,
    FormData: g.FormData,
    Blob: g.Blob,
    File: g.File,
    ReadableStream: g.ReadableStream,
    TextEncoder: g.TextEncoder,
    TextDecoder: g.TextDecoder,
    URL: g.URL,
    URLSearchParams: g.URLSearchParams,
    AbortController: g.AbortController,
    AbortSignal: g.AbortSignal,
    Event: g.Event,
    EventTarget: g.EventTarget,
    DOMException: g.DOMException,
    crypto: g.crypto,
    atob: g.atob,
    btoa: g.btoa,
    structuredClone: g.structuredClone,
    queueMicrotask: g.queueMicrotask,
    setTimeout: g.setTimeout,
    clearTimeout: g.clearTimeout,
    setInterval: g.setInterval,
    clearInterval: g.clearInterval,
    // Node 20 has no global WebSocket; `ws` speaks the same browser API.
    WebSocket: g.WebSocket ?? NodeWebSocket,
    navigator: { userAgent: 'Mozilla/5.0 (limrun browser-bundle test)' },
  };
  context['window'] = context;
  context['self'] = context;
  context['globalThis'] = context;
  return vm.createContext(context);
}

type MockServer = { url: string; close: () => Promise<void> };

/** Answers the REST list call and the Android and iOS instance WebSockets. */
async function startMockServer(): Promise<MockServer> {
  const server = http.createServer((req, res) => {
    if (req.url?.startsWith('/v1/android_instances')) {
      const firstPage = !req.url.includes('startingAfter');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify(firstPage ? [{ metadata: { id: 'android_1' }, status: { state: 'ready' } }] : []),
      );
      return;
    }
    res.writeHead(404).end();
  });
  const sockets = new WebSocketServer({ server });
  sockets.on('connection', (socket, req) => {
    const pathname = new URL(req.url ?? '/', 'http://x').pathname;
    socket.on('message', (data) => {
      const message = JSON.parse(data.toString());
      if (pathname === '/ws' && message.type === 'screenshot') {
        socket.send(
          JSON.stringify({ type: 'screenshot', id: message.id, dataUri: 'data:image/png;base64,AA==' }),
        );
      }
      if (pathname === '/signaling' && message.type === 'deviceInfo') {
        socket.send(
          JSON.stringify({
            type: 'deviceInfoResult',
            id: message.id,
            udid: 'udid-1',
            model: 'iPhone 16 Pro',
            osVersion: '27.0',
            screenWidth: 402,
            screenHeight: 874,
          }),
        );
      }
      if (pathname === '/signaling' && message.type === 'screenshot') {
        socket.send(
          JSON.stringify({
            type: 'screenshotResult',
            id: message.id,
            base64: 'AA==',
            width: 402,
            height: 874,
          }),
        );
        return;
      }
      if (message.type === 'deviceInfo' || message.type === 'screenshot') return;
      // Every other request succeeds with the fields its result parser reads.
      const reply: Record<string, unknown> =
        message.type === 'listApps' ?
          pathname === '/ws' ?
            { payload: { apps: [{ packageName: 'com.example', name: 'Example' }] } }
          : { apps: JSON.stringify([{ bundleId: 'com.example', name: 'Example', installType: 'user' }]) }
        : message.type === 'appInstallation' ?
          { result: 'success', bundleId: 'com.example', url: message.url }
        : pathname === '/ws' ? { payload: {} }
        : { recordingId: message.recordingId };
      socket.send(JSON.stringify({ type: `${message.type}Result`, id: message.id, ...reply }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${port}`,
    close: async () => {
      for (const client of sockets.clients) client.terminate();
      await new Promise((resolve) => sockets.close(resolve));
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

describe('browser bundle', () => {
  let bundle: string;
  let server: MockServer;

  beforeAll(async () => {
    bundle = await bundleForBrowser();
    server = await startMockServer();
  }, 60_000);

  afterAll(async () => {
    await server?.close();
  });

  test('bundles without Node built-ins or Node-only packages', async () => {
    const result = await esbuild.build({
      entryPoints: [path.join(srcDir, 'index.ts')],
      bundle: true,
      write: false,
      platform: 'browser',
      metafile: true,
      plugins: [browserSwap],
      logLevel: 'silent',
    });
    const nodeOnly = Object.keys(result.metafile.inputs).filter((input) =>
      /node_modules\/(ws|undici|https-proxy-agent|proxy-from-env|yauzl|@limrun\/xdelta3-wasm)\//.test(input),
    );
    expect(nodeOnly).toEqual([]);
  });

  test('calls the API and the instance clients with only web APIs', async () => {
    const context = browserContext();
    vm.runInContext(bundle, context);
    context['serverUrl'] = server.url;

    const run = vm.runInContext(
      `(async () => {
        const { Limrun, Ios, createInstanceClient } = LimrunSDK;
        const client = new Limrun({ apiKey: 'lim_test', baseURL: serverUrl, dangerouslyAllowBrowser: true });
        const page = await client.androidInstances.list();

        const android = await createInstanceClient({ apiUrl: serverUrl, token: 't', logLevel: 'none' });
        const androidShot = await android.screenshot();
        android.disconnect();

        const ios = await Ios.createInstanceClient({ apiUrl: serverUrl, token: 't', logLevel: 'none' });
        const iosShot = await ios.screenshot();
        const model = ios.deviceInfo.model;
        let nodeOnly;
        try {
          await ios.syncApp('/tmp/My.app');
        } catch (err) {
          nodeOnly = { name: err.constructor.name, message: err.message };
        }
        ios.disconnect();
        return { ids: page.items.map((i) => i.metadata.id), androidShot, iosShot, model, nodeOnly };
      })()`,
      context,
    );

    const result = await run;
    expect(result.ids).toEqual(['android_1']);
    expect(result.androidShot).toEqual({ dataUri: 'data:image/png;base64,AA==' });
    expect(result.iosShot).toEqual({ base64: 'AA==', width: 402, height: 874 });
    expect(result.model).toBe('iPhone 16 Pro');
    expect(result.nodeOnly.name).toBe('LimrunError');
    expect(result.nodeOnly.message).toMatch(/needs Node\.js and is not available in a browser/);
  }, 30_000);

  // The device messages a web console sends: installs, launches, captures, recordings and sound.
  test('sends the console device operations from a page', async () => {
    const context = browserContext();
    vm.runInContext(bundle, context);
    context['serverUrl'] = server.url;

    const run = vm.runInContext(
      `(async () => {
        const { Limrun, Ios, createInstanceClient } = LimrunSDK;
        const results = {};
        const step = async (name, call) => {
          try {
            await call();
            results[name] = 'ok';
          } catch (err) {
            results[name] = err.message;
          }
        };
        const options = { apiUrl: serverUrl, token: 't', logLevel: 'none' };

        const ios = await Ios.createInstanceClient(options);
        await step('ios.openUrl', () => ios.openUrl('https://example.com'));
        await step('ios.installApp', () => ios.installApp('https://example.com/app.zip', { md5: 'abc' }));
        await step('ios.launchApp', () => ios.launchApp('com.example', { mode: 'RelaunchIfRunning', env: { A: '1' } }));
        await step('ios.listApps', () => ios.listApps());
        await step('ios.startEventCapture', () => ios.startEventCapture({ persist: true }));
        await step('ios.startAppLogCapture', () => ios.startAppLogCapture({ bundleId: 'com.example', persist: true }));
        await step('ios.startRecording', () => ios.startRecording({ persist: true }));
        await step('ios.stopRecording', () => ios.stopRecording({ presignedUrl: 'https://example.com/upload' }));
        await step('ios.startPerformanceCapture', () => ios.startPerformanceCapture());
        await step('ios.startSpeakerRecording', () => ios.startSpeakerRecording({ recordingId: 'r1' }));
        await step('ios.stopSpeakerRecording', () => ios.stopSpeakerRecording('r1'));
        await step('ios.stopRecording to a local path', () => ios.stopRecording({ localPath: '/tmp/r.mp4' }));
        ios.disconnect();

        const android = await createInstanceClient(options);
        await step('android.openUrl', () => android.openUrl('https://example.com'));
        await step('android.launchApp', () => android.launchApp('com.example'));
        await step('android.listApps', () => android.listApps());
        await step('android.startEventCapture', () => android.startEventCapture({ persist: true }));
        await step('android.startAppLogCapture', () => android.startAppLogCapture({ bundleId: 'com.example' }));
        await step('android.startRecording', () => android.startRecording({ persist: true }));
        android.disconnect();

        const mac = await new Limrun({ baseURL: serverUrl }).macosInstances.createClient(options);
        await step('macos.launchApp', () => mac.launchApp('com.apple.TextEdit'));
        await step('macos.startEventCapture', () => mac.startEventCapture({ persist: true }));
        await step('macos.startPerformanceCapture', () => mac.startPerformanceCapture());
        await step('macos.startSpeakerRecording', () => mac.startSpeakerRecording({ recordingId: 'r1' }));
        mac.disconnect();
        return results;
      })()`,
      context,
    );

    const results = await run;
    const { ['ios.stopRecording to a local path']: localPath, ...operations } = results;
    expect(Object.entries(operations).filter(([, outcome]) => outcome !== 'ok')).toEqual([]);
    expect(Object.keys(operations)).toHaveLength(21);
    expect(localPath).toMatch(/needs Node\.js and is not available in a browser/);
  }, 30_000);

  test('keeps long-lived API keys out of web pages', () => {
    const context = browserContext();
    context['document'] = {};
    vm.runInContext(bundle, context);
    const construct = (options: string) =>
      vm.runInContext(
        `(() => { try { new LimrunSDK.Limrun(${options}); return 'ok'; } catch (err) { return err.message; } })()`,
        context,
      );

    expect(construct(`{ apiKey: 'lim_live_key' }`)).toMatch(/an API key would be readable by anyone/);
    expect(construct(`{ apiKey: 'lim_live_key', dangerouslyAllowBrowser: true }`)).toBe('ok');
    expect(construct(`{ apiKey: 'lim_st_short_lived' }`)).toBe('ok');
  });
});
