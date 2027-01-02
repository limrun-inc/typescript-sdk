import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeviceStream, type DeviceStream } from './device-stream';
import { attachVideoStream } from './video-playback';
import { act, createElement, createRef, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import {
  RemoteControl,
  type RemoteControlHandle,
  type RemoteControlProps,
} from '../components/remote-control';
import { defaultRemoteControlAssets } from '../frame-assets';
import { CONTROL_MSG_TYPE, axElementAtPoint, axElementSelectorExpression, normalizeIosTree } from '../core';

vi.mock('./video-playback', () => ({
  attachVideoStream: vi.fn((video, stream) => {
    video.srcObject = stream;
    return vi.fn();
  }),
}));

class Socket extends EventTarget {
  static OPEN = 1;
  static CONNECTING = 0;
  static sockets: Socket[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: ((error: unknown) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  sent: Record<string, any>[] = [];
  close = vi.fn(() => {
    this.readyState = 3;
  });
  constructor(readonly url: string) {
    super();
    Socket.sockets.push(this);
  }
  send(value: string) {
    this.sent.push(JSON.parse(value));
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  message(message: object) {
    const event = new MessageEvent('message', { data: JSON.stringify(message) });
    this.dispatchEvent(event);
    this.onmessage?.(event);
  }
  drop() {
    this.readyState = 3;
    this.onclose?.();
  }
}
class Stream {
  constructor(readonly tracks: MediaStreamTrack[]) {}
  getTracks() {
    return this.tracks;
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video');
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio');
  }
  addTrack(track: MediaStreamTrack) {
    this.tracks.push(track);
  }
}
class Peer extends EventTarget {
  static peers: Peer[] = [];
  connectionState = 'new';
  iceConnectionState = 'new';
  onconnectionstatechange: (() => void) | null = null;
  oniceconnectionstatechange: (() => void) | null = null;
  ontrack: ((event: RTCTrackEvent) => void) | null = null;
  onicecandidate: ((event: RTCPeerConnectionIceEvent) => void) | null = null;
  transceivers: any[] = [];
  channel = {
    readyState: 'connecting',
    onopen: null as (() => void) | null,
    onclose: null as (() => void) | null,
    onerror: null,
    close: vi.fn(),
    send: vi.fn(),
  };
  remoteDescription: unknown;
  close = vi.fn();
  getStats = vi.fn(
    async () =>
      new Map([
        [
          'video',
          {
            id: 'video',
            type: 'inbound-rtp',
            kind: 'video',
            timestamp: Date.now(),
            framesDecoded: Date.now() / 20,
          },
        ],
      ]) as unknown as RTCStatsReport,
  );
  createOffer = vi.fn(async () => ({ type: 'offer', sdp: 'offer-sdp' }));
  setLocalDescription = vi.fn(async () => {});
  setRemoteDescription = vi.fn(async (value) => {
    this.remoteDescription = value;
  });
  addIceCandidate = vi.fn(async () => {});
  createDataChannel = vi.fn(() => this.channel);
  getTransceivers = () => this.transceivers;
  constructor(readonly configuration: RTCConfiguration) {
    super();
    Peer.peers.push(this);
  }
  addTransceiver(kind: string, options: { direction: string }) {
    const transceiver = {
      direction: options.direction,
      currentDirection: options.direction,
      receiver: {
        track: { kind, id: `${kind}${this.transceivers.length}`, readyState: 'live' },
        jitterBufferTarget: 0,
      },
      sender: {
        replaceTrack: vi.fn(async () => {}),
        getParameters: () => ({ encodings: [{}] }),
        setParameters: vi.fn(async () => {}),
      },
      setCodecPreferences: vi.fn(),
    };
    this.transceivers.push(transceiver);
    return transceiver;
  }
  fail() {
    this.connectionState = 'failed';
    this.onconnectionstatechange?.();
  }
  connected() {
    this.channel.readyState = 'open';
    this.channel.onopen?.();
  }
  track(id = 'video0') {
    const track = { kind: 'video', id } as MediaStreamTrack;
    const stream = new Stream([track]);
    this.ontrack?.({
      track,
      streams: [stream],
      receiver: this.transceivers[1].receiver,
    } as unknown as RTCTrackEvent);
    return stream;
  }
}
const clients: DeviceStream[] = [];
let mountedRoot: ReturnType<typeof createRoot> | undefined;
function create(
  options: Parameters<typeof createDeviceStream>[0] = { url: 'wss://host/ios_test', token: 'secret' },
) {
  const client = createDeviceStream(options);
  clients.push(client);
  return client;
}
const flush = async () => {
  for (let i = 0; i < 15; i++) await Promise.resolve();
};
async function handshake(client?: DeviceStream, config: object = {}) {
  client?.start();
  await flush();
  const socket = Socket.sockets.at(-1)!;
  socket.open();
  await flush();
  socket.message({ type: 'rtcConfiguration', rtcConfiguration: { iceServers: [] }, ...config });
  await flush();
  return { socket, peer: Peer.peers.at(-1)! };
}
beforeEach(() => {
  vi.useFakeTimers();
  Socket.sockets = [];
  Peer.peers = [];
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('RTCPeerConnection', Peer);
  vi.stubGlobal('MediaStream', Stream);
  vi.stubGlobal(
    'RTCSessionDescription',
    class {
      constructor(value: object) {
        Object.assign(this, value);
      }
    },
  );
  vi.stubGlobal(
    'RTCIceCandidate',
    class {
      constructor(value: object) {
        Object.assign(this, value);
      }
    },
  );
  vi.stubGlobal('RTCRtpReceiver', {
    getCapabilities: () => ({
      codecs: ['VP8', 'H264', 'H265', 'VP9'].map((v) => ({ mimeType: `video/${v}` })),
    }),
  });
  vi.stubGlobal('RTCRtpSender', { getCapabilities: () => ({ codecs: [] }) });
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
});
afterEach(async () => {
  if (mountedRoot) await act(async () => mountedRoot!.unmount());
  mountedRoot = undefined;
  document.body.replaceChildren();
  clients.splice(0).forEach((client) => client.dispose());
  await flush();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

function respondWithTree(socket: Socket) {
  const request = socket.sent.filter((message) => message.type === 'elementTree').at(-1)!;
  socket.message({
    type: 'elementTreeResult',
    id: request.id,
    json: JSON.stringify([
      {
        frame: { x: 0, y: 0, width: 100, height: 200 },
        type: 'Application',
        children: [
          {
            frame: { x: 10, y: 10, width: 50, height: 50 },
            type: 'Button',
            AXLabel: 'Continue',
            AXUniqueId: 'continue',
          },
        ],
      },
    ]),
  });
}

describe('headless device stream', () => {
  it.each([undefined, true, false])(
    'handles a dropped session with autoReconnect=%s',
    async (autoReconnect) => {
      const client = create({ url: 'wss://host/ios_test', token: 'secret', autoReconnect });
      const { peer } = await handshake(client);
      peer.connected();
      peer.fail();
      expect(client.getState().connection).toBe(autoReconnect === false ? 'failed' : 'reconnecting');
      await vi.advanceTimersByTimeAsync(1000);
      expect(Socket.sockets).toHaveLength(autoReconnect === false ? 1 : 2);
    },
  );

  describe('when the network drops', () => {
    const dropOffline = async () => {
      const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
      const client = create();
      const { peer } = await handshake(client);
      peer.connected();
      peer.iceConnectionState = 'disconnected';
      peer.oniceconnectionstatechange?.();
      await vi.advanceTimersByTimeAsync(3000);
      // The grace period already waited, so the first retry follows it at once.
      await vi.advanceTimersByTimeAsync(1);
      expect(Socket.sockets).toHaveLength(2);
      const failAttempt = async () => {
        Socket.sockets.at(-1)!.drop();
        await flush();
      };
      const goOnline = () => {
        onLine.mockReturnValue(true);
        window.dispatchEvent(new Event('online'));
      };
      return { client, onLine, failAttempt, goOnline };
    };

    it('keeps its attempts while offline and reconnects as soon as the browser is online', async () => {
      const { client, failAttempt, goOnline } = await dropOffline();
      for (let attempt = 0; attempt < 10; attempt++) {
        await failAttempt();
        await vi.advanceTimersByTimeAsync(5000);
      }
      await failAttempt();
      expect(client.getState().connection).toBe('reconnecting');
      const offlineAttempts = Socket.sockets.length;
      goOnline();
      expect(Socket.sockets).toHaveLength(offlineAttempts + 1);
      const { peer } = await handshake();
      peer.connected();
      expect(client.getState().controlReady).toBe(true);
    });

    it('starts the attempts over when the browser is online again', async () => {
      const { client, onLine, failAttempt, goOnline } = await dropOffline();
      // Two attempts fail before the browser notices that it is offline.
      onLine.mockReturnValue(true);
      await failAttempt();
      await vi.advanceTimersByTimeAsync(1000);
      await failAttempt();
      await vi.advanceTimersByTimeAsync(2000);
      onLine.mockReturnValue(false);
      await failAttempt();
      goOnline();
      await failAttempt();
      expect(client.getState().connection).toBe('reconnecting');
    });

    it('notices a terminated instance when the browser wrongly reports being offline', async () => {
      const { client, failAttempt } = await dropOffline();
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(null, { status: 404 })),
      );
      await failAttempt();
      expect(client.getState().connection).toBe('terminated');
    });

    it('gives up when the server refuses it and the browser wrongly reports being offline', async () => {
      const { client, failAttempt } = await dropOffline();
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(null, { status: 401 })),
      );
      for (let attempt = 0; attempt < 4; attempt++) {
        await failAttempt();
        await vi.advanceTimersByTimeAsync(5000);
      }
      expect(client.getState().connection).toBe('failed');
    });

    it('keeps its attempts when it goes offline after the server answered', async () => {
      const { client, onLine, failAttempt } = await dropOffline();
      const fetch = vi.fn(async () => new Response(null, { status: 401 }));
      vi.stubGlobal('fetch', fetch);
      onLine.mockReturnValue(true);
      for (const delay of [1000, 2000]) {
        await failAttempt();
        await vi.advanceTimersByTimeAsync(delay);
      }
      fetch.mockRejectedValue(new TypeError('Failed to fetch'));
      onLine.mockReturnValue(false);
      window.dispatchEvent(new Event('offline'));
      await failAttempt();
      expect(client.getState().connection).toBe('reconnecting');
    });

    it('counts a refusal that arrives while a later attempt fails', async () => {
      const { client, failAttempt } = await dropOffline();
      let answer!: (response: Response) => void;
      const fetch = vi.fn(async () => new Response(null, { status: 401 }));
      fetch.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
      vi.stubGlobal('fetch', fetch);
      await failAttempt();
      window.dispatchEvent(new Event('online'));
      await failAttempt();
      expect(fetch).toHaveBeenCalledOnce();
      answer(new Response(null, { status: 401 }));
      for (let attempt = 0; attempt < 4; attempt++) {
        await vi.advanceTimersByTimeAsync(5000);
        await failAttempt();
      }
      expect(client.getState().connection).toBe('failed');
      expect(fetch.mock.calls.length).toBeGreaterThan(1);
    });

    it('still gives up when attempts fail online', async () => {
      const { client, failAttempt, goOnline } = await dropOffline();
      await failAttempt();
      goOnline();
      for (let attempt = 0; attempt < 3; attempt++) {
        await failAttempt();
        await vi.advanceTimersByTimeAsync(2000);
      }
      expect(client.getState().connection).toBe('failed');
      const attempts = Socket.sockets.length;
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(60000);
      expect(Socket.sockets).toHaveLength(attempts);
    });

    it('does not reconnect after the caller stops the client', async () => {
      const { client, failAttempt, goOnline } = await dropOffline();
      await failAttempt();
      const attempts = Socket.sockets.length;
      client.stop();
      goOnline();
      await vi.advanceTimersByTimeAsync(60000);
      expect(Socket.sockets).toHaveLength(attempts);
    });
  });

  it('retries a dropped session with the latest token', async () => {
    const client = create({ url: 'wss://host/ios_test', token: 'secret' });
    const { peer } = await handshake(client);
    peer.connected();
    client.updateOptions({ token: 'rotated' });
    expect(Socket.sockets).toHaveLength(1);
    peer.fail();
    await vi.advanceTimersByTimeAsync(1000);
    expect(Socket.sockets).toHaveLength(2);
    expect(new URL(Socket.sockets[1]!.url).searchParams.get('token')).toBe('rotated');
  });

  it.each([undefined, false])(
    'handles prolonged ICE disconnection with autoReconnect=%s',
    async (autoReconnect) => {
      const client = create({ url: 'wss://host/ios_test', token: 'secret', autoReconnect });
      const { peer } = await handshake(client);
      peer.connected();
      peer.iceConnectionState = 'disconnected';
      peer.oniceconnectionstatechange?.();
      await vi.advanceTimersByTimeAsync(4000);
      expect(Socket.sockets).toHaveLength(autoReconnect === false ? 1 : 2);
    },
  );

  it('does not notify empty accessibility snapshots on mount, disable, or repeated cleanup', async () => {
    const onAxSnapshotChange = vi.fn();
    const client = create({
      url: 'wss://host/ios_test',
      token: 'secret',
      inspectMode: true,
      onAxSnapshotChange,
    });
    const { peer } = await handshake(client);
    peer.connected();
    await flush();
    expect(onAxSnapshotChange).not.toHaveBeenCalled();
    client.updateOptions({ inspectMode: false });
    client.reconnect();
    client.stop();
    client.stop();
    await flush();
    expect(onAxSnapshotChange).not.toHaveBeenCalled();
  });

  it('preserves the reconnecting transition when manually restarting an automatic retry', async () => {
    const onConnectionStateChange = vi.fn();
    const client = create({
      platform: 'ios',
      autoReconnect: true,
      onConnectionStateChange,
      transport: { connect: () => new Socket('wss://proxy') as unknown as WebSocket },
    });
    const { peer } = await handshake(client);
    peer.connected();
    peer.fail();
    expect(client.getState().connection).toBe('reconnecting');
    onConnectionStateChange.mockClear();
    client.reconnect();
    await flush();
    expect(client.getState().connection).toBe('reconnecting');
    expect(onConnectionStateChange).not.toHaveBeenCalled();
    const replacement = Socket.sockets.at(-1)!;
    replacement.open();
    await flush();
    replacement.message({ type: 'rtcConfiguration', rtcConfiguration: { iceServers: [] } });
    await flush();
    const nextPeer = Peer.peers.at(-1)!;
    nextPeer.connected();
    const video = document.createElement('video');
    client.attachVideo(video);
    nextPeer.track();
    video.dispatchEvent(new Event('loadeddata'));
    expect(onConnectionStateChange.mock.calls).toEqual([['connected']]);
    client.stop();
    client.start();
    expect(client.getState().connection).toBe('connecting');
  });

  it('clears control readiness when the data channel closes and ignores an old channel after reconnect', async () => {
    const client = create();
    const { peer } = await handshake(client);
    peer.connected();
    const close = peer.channel.onclose!;
    peer.channel.readyState = 'closed';
    close();
    expect(client.getState().controlReady).toBe(false);
    client.sendText('ignored');
    expect(peer.channel.send).not.toHaveBeenCalled();
    const next = await handshake(client);
    next.peer.connected();
    close();
    expect(client.getState().controlReady).toBe(true);
    client.sendText('new connection');
    expect(next.peer.channel.send).toHaveBeenCalledOnce();
  });
  it.each(['retry gap', 'pending transport'])(
    'keeps a visible session alive after visibility changes during %s',
    async (phase) => {
      let finishConnect!: (socket: WebSocket) => void;
      const connect = vi.fn<() => WebSocket | Promise<WebSocket>>(
        () => new Socket('wss://proxy') as unknown as WebSocket,
      );
      const client = create({ platform: 'ios', autoReconnect: true, transport: { connect } });
      const { peer } = await handshake(client);
      peer.connected();
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      document.dispatchEvent(new Event('visibilitychange'));
      peer.fail();
      if (phase === 'pending transport') {
        connect.mockImplementationOnce(
          () =>
            new Promise<WebSocket>((resolve) => {
              finishConnect = resolve;
            }),
        );
        await vi.advanceTimersByTimeAsync(1000);
      }
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
      document.dispatchEvent(new Event('visibilitychange'));
      if (phase === 'pending transport') {
        finishConnect(new Socket('wss://proxy') as unknown as WebSocket);
        await flush();
      } else await vi.advanceTimersByTimeAsync(1000);
      const replacement = Socket.sockets.at(-1)!;
      replacement.open();
      await flush();
      replacement.message({ type: 'rtcConfiguration', rtcConfiguration: { iceServers: [] } });
      await flush();
      Peer.peers.at(-1)!.connected();
      await vi.advanceTimersByTimeAsync(20000);
      expect(replacement.sent.filter((message) => message.type === 'keepAlive')).toHaveLength(2);
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(20000);
      expect(replacement.sent.filter((message) => message.type === 'keepAlive')).toHaveLength(2);
    },
  );

  it('honors a slow termination verdict after retries exhaust', async () => {
    let finishProbe!: (result: boolean) => void;
    const isTerminated = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          finishProbe = resolve;
        }),
    );
    const onTerminated = vi.fn();
    const client = create({
      platform: 'ios',
      autoReconnect: true,
      onTerminated,
      transport: {
        connect: () => new Socket('wss://proxy') as unknown as WebSocket,
        isTerminated,
      },
    });
    const { peer } = await handshake(client);
    peer.connected();
    peer.fail();
    // Open each retry socket, then fail its RTC configuration request before the probe returns.
    for (let attempt = 0; attempt < 3; attempt++) {
      await vi.advanceTimersByTimeAsync(2000);
      const socket = Socket.sockets.at(-1)!;
      socket.open();
      await flush();
      const request = socket.sent.find((message) => message.type === 'requestRtcConfiguration')!;
      socket.message({
        type: 'signalingError',
        requestType: 'requestRtcConfiguration',
        sessionId: request.sessionId,
        error: 'gone',
      });
      await flush();
    }
    expect(client.getState().connection).toBe('failed');
    expect(isTerminated).toHaveBeenCalledOnce();
    finishProbe(true);
    await flush();
    expect(client.getState().connection).toBe('terminated');
    expect(onTerminated).toHaveBeenCalledOnce();
  });

  it('isolates termination probes across an explicit restart', async () => {
    const probes: ((value: boolean) => void)[] = [];
    const isTerminated = vi.fn(() => new Promise<boolean>((resolve) => probes.push(resolve)));
    const client = create({
      platform: 'ios',
      autoReconnect: true,
      transport: { connect: () => new Socket('wss://proxy') as unknown as WebSocket, isTerminated },
    });
    const first = await handshake(client);
    first.peer.connected();
    first.peer.fail();
    client.stop();
    const second = await handshake(client);
    second.peer.connected();
    second.peer.fail();
    expect(isTerminated).toHaveBeenCalledTimes(2);
    probes[0](true);
    await flush();
    expect(client.getState().connection).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(1000);
    const third = Socket.sockets.at(-1)!;
    third.drop();
    await flush();
    expect(isTerminated).toHaveBeenCalledTimes(2);
    probes[1](true);
    await flush();
    expect(client.getState().connection).toBe('terminated');
  });

  it.each([false, true])(
    'preserves playing WebRTC after signaling closes with autoReconnect=%s',
    async (autoReconnect) => {
      const client = create({ url: 'wss://host/ios_test', token: 'secret', autoReconnect });
      const video = document.createElement('video');
      client.attachVideo(video);
      const { socket, peer } = await handshake(client);
      peer.connected();
      const stream = peer.track();
      video.dispatchEvent(new Event('loadeddata'));
      socket.drop();
      await vi.advanceTimersByTimeAsync(20000);
      expect(client.getState()).toMatchObject({
        connection: 'connected',
        videoReady: true,
        controlReady: true,
      });
      expect(video.srcObject).toBe(stream);
      expect(peer.close).not.toHaveBeenCalled();
      expect(Socket.sockets).toHaveLength(1);
      client.pressButton('home');
      expect(peer.channel.send).toHaveBeenCalledTimes(2);
    },
  );
  it.each(['stop', 'reconnect', 'drop', 'dispose'] as const)(
    'clears the accessibility snapshot on %s',
    async (action) => {
      const onAxSnapshotChange = vi.fn();
      const client = create({
        url: 'wss://host/ios_test',
        token: 'secret',
        inspectMode: true,
        onAxSnapshotChange,
      });
      const { socket, peer } = await handshake(client);
      peer.connected();
      respondWithTree(socket);
      await flush();
      vi.runAllTicks();
      expect(onAxSnapshotChange.mock.lastCall![0].elements).toHaveLength(1);
      onAxSnapshotChange.mockClear();
      if (action === 'drop') peer.fail();
      else client[action]();
      await flush();
      vi.runAllTicks();
      expect(client.getAxSnapshot()).toBeNull();
      expect(onAxSnapshotChange.mock.calls).toEqual([[null]]);
      client.stop();
      client.stop();
      await flush();
      expect(onAxSnapshotChange.mock.calls).toEqual([[null]]);
    },
  );

  it('discards a queued snapshot when inspection stops and emits one clear notification', async () => {
    const queued: VoidFunction[] = [];
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation((callback) => queued.push(callback));
    const onAxSnapshotChange = vi.fn();
    const client = create({
      url: 'wss://host/ios_test',
      token: 'secret',
      inspectMode: true,
      onAxSnapshotChange,
    });
    const { socket, peer } = await handshake(client);
    peer.connected();
    respondWithTree(socket);
    await flush();
    expect(client.getAxSnapshot()?.elements).toHaveLength(1);
    client.updateOptions({ inspectMode: false });
    client.updateOptions({ inspectMode: false, autoReconnect: true });
    queued.forEach((callback) => callback());
    expect(onAxSnapshotChange.mock.calls).toEqual([[null]]);
  });

  it('keeps stats cadence and deltas across callback and live option updates', async () => {
    const first = vi.fn();
    const next = vi.fn();
    const client = create({ url: 'wss://host/ios_test', token: 'secret', onPlaybackStats: first });
    const { peer } = await handshake(client);
    peer.connectionState = 'connected';
    peer.dispatchEvent(new Event('connectionstatechange'));
    await flush();
    expect(first.mock.lastCall![0].video[0].fps).toBeUndefined();
    client.updateOptions({
      onPlaybackStats: next,
      jitterBufferTargetMs: 10,
      autoReconnect: true,
      microphoneEnabled: false,
      inspectMode: false,
    });
    await flush();
    expect(peer.getStats).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(next.mock.lastCall![0]).toMatchObject({
      requestedTargetMs: 10,
      video: [{ intervalMs: 2000, fps: 50 }],
    });
    expect(first).toHaveBeenCalledTimes(1);
    client.updateOptions({ onPlaybackStats: undefined });
    await vi.advanceTimersByTimeAsync(2000);
    expect(peer.getStats).toHaveBeenCalledTimes(2);
  });

  it('exports accessibility helpers for custom inspectors', () => {
    const snapshot = normalizeIosTree([
      {
        frame: { x: 0, y: 0, width: 100, height: 200 },
        type: 'Application',
        children: [
          {
            frame: { x: 10, y: 10, width: 50, height: 50 },
            type: 'Button',
            AXLabel: 'Continue',
            AXUniqueId: 'continue',
          },
        ],
      },
    ]);
    const element = axElementAtPoint(snapshot, 20, 20)!;
    expect(element.label).toBe('Continue');
    expect(axElementSelectorExpression(element, 'ios')).toContain('continue');
  });
  it.each(['ios', 'android'] as const)(
    'keeps %s watch-only streams live without input or media capture',
    async (platform) => {
      const getUserMedia = vi.fn();
      vi.stubGlobal('navigator', { onLine: true, mediaDevices: { getUserMedia } });
      const client = create({
        url: `wss://host/${platform}_test`,
        token: 'view-token',
        watchOnly: true,
        microphoneEnabled: true,
        openUrl: 'myapp://home',
      });
      const { socket, peer } = await handshake(client, { cameraSupported: true });
      peer.connected();
      peer.track();
      expect(client.getState().controlReady).toBe(false);
      expect(peer.transceivers.every((t) => t.direction === 'recvonly')).toBe(true);
      client.sendTouch('begin', 10, 10, 390, 844);
      client.sendText('ignored');
      client.pressButton('home');
      client.rotate();
      client.sendDisplayTouch(0, 1, 0.5, 0.5);
      client.openUrl('myapp://other');
      await expect(client.sendDuoControl('setHingeAngle', { angleDegrees: 90 })).rejects.toThrow(
        'watch-only',
      );
      await expect(client.terminateApp('com.example.app')).rejects.toThrow('watch-only');
      socket.message({ type: 'cameraRequest', active: true });
      socket.message({ type: 'microphoneRequest', active: true });
      client.updateOptions({ microphoneEnabled: false });
      client.updateOptions({ microphoneEnabled: true });
      await flush();
      expect(getUserMedia).not.toHaveBeenCalled();
      expect(peer.channel.send).not.toHaveBeenCalled();
      expect(socket.sent.some((m) => ['openUrl', 'microphoneStart', 'cameraResult'].includes(m.type))).toBe(
        false,
      );
      const screenshot = client.screenshot();
      socket.message({ type: 'screenshotResult', id: socket.sent.at(-1)!.id, base64: 'cG5n' });
      await expect(screenshot).resolves.toEqual({ dataUri: 'data:image/png;base64,cG5n' });
      await vi.advanceTimersByTimeAsync(10000);
      expect(socket.sent.some((m) => m.type === 'keepAlive')).toBe(true);
    },
  );

  it.each(['macos', 'windows', 'chrome'])(
    'sends imperative keys to a %s guest as Mac key codes, with their modifiers around them',
    async (platform) => {
      const client = create({ url: `wss://host/v1/${platform}_test/endpointWebSocket`, token: 'secret' });
      const { peer } = await handshake(client);
      peer.connected();
      client.sendKeyEvent({ type: 'keydown', code: 'KeyC', metaKey: true, shiftKey: true });
      client.sendKeyEvent({ type: 'keyup', code: 'KeyC', metaKey: true, shiftKey: true });
      // A modifier sent as the key itself, on either side, is not pressed twice.
      client.sendKeyEvent({ type: 'keydown', code: 'MetaLeft', metaKey: true });
      client.sendKeyEvent({ type: 'keydown', code: 'ShiftRight', shiftKey: true });
      const keys = peer.channel.send.mock.calls.map(([data]: [ArrayBuffer]) => {
        const view = new DataView(data);
        return [view.getUint8(0), view.getUint8(1), view.getUint16(2, true)];
      });
      expect(keys).toEqual([
        [41, 0, 0x37],
        [41, 0, 0x38],
        [41, 0, 0x08],
        [41, 1, 0x08],
        [41, 1, 0x38],
        [41, 1, 0x37],
        [41, 0, 0x37],
        [41, 0, 0x3c],
      ]);
    },
  );

  // A desktop guest serves no element tree, so inspect mode has nothing to poll.
  it.each(['macos', 'windows', 'chrome'])(
    'requests no element tree from a %s guest in inspect mode',
    async (platform) => {
      const client = create({
        url: `wss://host/v1/${platform}_test/endpointWebSocket`,
        token: 'secret',
        inspectMode: true,
      });
      const { socket, peer } = await handshake(client);
      peer.connected();
      await vi.advanceTimersByTimeAsync(5000);
      expect(socket.sent.some((message) => message.type === 'elementTree')).toBe(false);
    },
  );

  it('reports the text a guest copied, and nothing for a frame without text', async () => {
    const onClipboardChange = vi.fn();
    const client = create({
      url: 'wss://host/v1/chrome_test/endpointWebSocket',
      token: 'secret',
      onClipboardChange,
    });
    const { socket } = await handshake(client);
    socket.message({ type: 'clipboardChanged' });
    socket.message({ type: 'clipboardChanged', text: 'héllo\n✓' });
    expect(onClipboardChange.mock.calls).toEqual([['héllo\n✓']]);
  });

  it("reports the guest pointer's shape as a CSS cursor, and nothing that could load a page", async () => {
    const onCursorChange = vi.fn();
    const client = create({
      url: 'wss://host/v1/chrome_test/endpointWebSocket',
      token: 'secret',
      onCursorChange,
    });
    const { socket } = await handshake(client);
    socket.message({ type: 'cursorChanged', name: 'nwse-resize' });
    socket.message({ type: 'cursorChanged', image: 'iVBORw0KGgo=', x: 5 });
    socket.message({ type: 'cursorChanged', name: 'url(https://example.com/a.png), auto' });
    socket.message({ type: 'cursorChanged', image: 'a) , url(https://example.com/a.png' });
    expect(onCursorChange.mock.calls).toEqual([
      ['nwse-resize'],
      ['url(data:image/png;base64,iVBORw0KGgo=) 5 0, default'],
    ]);
    // A page may have hidden the pointer when the stream drops.
    onCursorChange.mockClear();
    client.dispose();
    expect(onCursorChange.mock.calls).toEqual([[null]]);
  });

  it('leaves token permission inference to the host when using core directly', async () => {
    const token = `lim_st_header.${btoa(JSON.stringify({ scopes: ['ios:ios_test:watch'] }))}.signature`;
    const client = create({ url: 'wss://host/ios_test', token });
    const { peer } = await handshake(client);
    peer.connected();
    expect(client.getState().controlReady).toBe(true);
    client.sendTouch('begin', 10, 10, 390, 844);
    expect(peer.channel.send).toHaveBeenCalled();
  });

  it('negotiates the same codecs, uses shared playback, and sends input and screenshot commands', async () => {
    const client = create();
    const video = document.createElement('video');
    const detach = client.attachVideo(video);
    const { socket, peer } = await handshake(client);
    expect(new URL(socket.url).searchParams.get('token')).toBe('secret');
    expect(peer.configuration.iceTransportPolicy).toBe('relay');
    expect(peer.transceivers[1].setCodecPreferences.mock.calls[0][0].map((c: any) => c.mimeType)).toEqual([
      'video/H265',
      'video/H264',
      'video/VP8',
      'video/VP9',
    ]);
    peer.connected();
    const stream = peer.track();
    expect(attachVideoStream).toHaveBeenCalledWith(video, stream, expect.any(Function));
    video.dispatchEvent(new Event('loadeddata'));
    expect(client.getState()).toMatchObject({
      connection: 'connected',
      videoReady: true,
      controlReady: true,
    });
    client.sendTouch('begin', 25, 50, 390, 844);
    client.sendTouch('end', 25, 50, 390, 844);
    expect(new DataView(peer.channel.send.mock.calls[0][0]).getInt32(10, true)).toBe(25);
    expect(new DataView(peer.channel.send.mock.calls[1][0]).getUint16(22, true)).toBe(0);
    client.sendText('hello');
    client.pressButton('home');
    expect(peer.channel.send).toHaveBeenCalledTimes(5);
    const result = client.screenshot();
    const request = socket.sent.at(-1)!;
    socket.message({ type: 'screenshotResult', id: request.id, base64: 'cG5n' });
    await expect(result).resolves.toEqual({ dataUri: 'data:image/png;base64,cG5n' });
    detach();
    expect(video.srcObject).toBeNull();
    client.dispose();
    await flush();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('supports an authenticated proxy socket on an HTTP origin without adding credentials or probing its URL', async () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    const socket = new Socket('wss://t3/device?ticket=host-ticket');
    socket.open();
    const connect = vi.fn(() => socket as unknown as WebSocket);
    const client = create({ platform: 'android', transport: { connect }, autoReconnect: true });
    client.start();
    await flush();
    expect(socket.sent[0]?.type).toBe('requestRtcConfiguration');
    expect(socket.sent[0]?.sessionId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    socket.message({ type: 'rtcConfiguration', rtcConfiguration: { iceServers: [] } });
    await flush();
    const peer = Peer.peers[0]!;
    peer.connected();
    expect(peer.transceivers.map((t) => t.direction)).toEqual(['recvonly', 'recvonly']);
    const pending = client.screenshot();
    const rejected = expect(pending).rejects.toThrow('disconnected');
    peer.fail();
    await rejected;
    expect(client.getState().connection).toBe('reconnecting');
    expect(socket.url).toBe('wss://t3/device?ticket=host-ticket');
    client.stop();
    await flush();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('keeps initial transient ICE failures alive until the control channel opens', async () => {
    const client = create();
    const { peer } = await handshake(client);
    peer.connectionState = 'failed';
    peer.onconnectionstatechange?.();
    peer.iceConnectionState = 'failed';
    peer.oniceconnectionstatechange?.();
    expect(peer.close).not.toHaveBeenCalled();
    peer.connected();
    expect(client.getState().controlReady).toBe(true);
  });
  it.each(['opening', 'configuration'])('cancels a pending %s handshake when disposed', async (stage) => {
    const client = create();
    client.start();
    await flush();
    if (stage === 'configuration') {
      Socket.sockets[0]!.open();
      await flush();
    }
    client.dispose();
    await flush();
    expect(vi.getTimerCount()).toBe(0);
    expect(Socket.sockets[0]!.close).toHaveBeenCalledOnce();
    expect(() => client.start()).toThrow('disposed');
  });
  it('closes a proxy socket whose asynchronous creation finishes after stop', async () => {
    let resolve!: (value: WebSocket) => void;
    const client = create({
      platform: 'ios',
      transport: {
        connect: () =>
          new Promise((r) => {
            resolve = r;
          }),
      },
    });
    client.start();
    client.stop();
    const socket = new Socket('wss://proxy');
    resolve(socket as unknown as WebSocket);
    await flush();
    expect(socket.close).toHaveBeenCalledOnce();
    expect(client.getState().connection).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
  });
  it.each(['ios', 'macos', 'android'])('offers to receive speaker audio on %s', async (platform) => {
    const { socket, peer } = await handshake(create({ url: `wss://host/${platform}_test`, token: 'secret' }));
    expect(peer.createOffer).toHaveBeenCalledWith(expect.objectContaining({ offerToReceiveAudio: true }));
    expect(socket.sent.find((m) => m.type === 'offer')!.speakerAudio).toBe(true);
  });
  const speakerTrackEvent = (peer: Peer) => {
    const track = { kind: 'audio', id: 'speaker0' } as MediaStreamTrack;
    peer.ontrack?.({
      track,
      streams: [new Stream([track])],
      receiver: peer.transceivers[0].receiver,
    } as unknown as RTCTrackEvent);
    return track;
  };
  const audioElement = (play: (audio: HTMLAudioElement) => Promise<void> = async () => {}) => {
    const audio = document.createElement('audio');
    audio.muted = true;
    audio.play = vi.fn(() => play(audio));
    return audio;
  };
  it('tells limulator whether the viewer listens, once it answered and on every change', async () => {
    const client = create({ url: 'wss://host/ios_test', token: 'secret', speakerMuted: false });
    const { socket } = await handshake(client);
    const speakerMessages = () => socket.sent.filter((m) => m.type === 'speakerAudio');
    const offer = socket.sent.find((m) => m.type === 'offer')!;
    expect(speakerMessages()).toEqual([]);
    socket.message({ type: 'answer', sdp: 'v=0' });
    await flush();
    expect(speakerMessages()).toEqual([{ type: 'speakerAudio', sessionId: offer.sessionId, enabled: true }]);
    client.updateOptions({ speakerMuted: true });
    client.updateOptions({ speakerMuted: true });
    expect(speakerMessages().map((m) => m.enabled)).toEqual([true, false]);
  });
  it.each(['macos', 'android'])('tells a %s device whether the viewer listens', async (platform) => {
    const client = create({ url: `wss://host/${platform}_test`, token: 'secret', speakerMuted: false });
    const { socket } = await handshake(client);
    const offer = socket.sent.find((m) => m.type === 'offer')!;
    socket.message({ type: 'answer', sdp: 'v=0' });
    await flush();
    client.updateOptions({ speakerMuted: true });
    expect(socket.sent.filter((m) => m.type === 'speakerAudio')).toEqual([
      { type: 'speakerAudio', sessionId: offer.sessionId, enabled: true },
      { type: 'speakerAudio', sessionId: offer.sessionId, enabled: false },
    ]);
  });
  it('keeps a muted viewer quiet', async () => {
    const client = create({ url: 'wss://host/ios_test', token: 'secret' });
    const { socket } = await handshake(client);
    socket.message({ type: 'answer', sdp: 'v=0' });
    await flush();
    expect(socket.sent.filter((m) => m.type === 'speakerAudio')).toEqual([]);
  });
  it('plays speaker audio through audio elements, apart from the screen', async () => {
    const client = create({ url: 'wss://host/ios_test', token: 'secret' });
    const { peer } = await handshake(client);
    peer.connected();
    const early = audioElement();
    client.attachAudio(early);
    const video = document.createElement('video');
    client.attachVideo(video);
    const screen = peer.track();
    const speaker = speakerTrackEvent(peer);
    const late = audioElement();
    client.attachAudio(late);
    for (const audio of [early, late]) {
      expect((audio.srcObject as unknown as Stream).getTracks()).toEqual([speaker]);
      expect(audio.play).toHaveBeenCalledOnce();
    }
    expect((video.srcObject as unknown as Stream).getTracks()).toEqual(screen.getTracks());
  });
  it('keeps refused speaker audio playing muted and reports it', async () => {
    const onSpeakerBlocked = vi.fn();
    const client = create({
      url: 'wss://host/ios_test',
      token: 'secret',
      onSpeakerBlocked,
    });
    const { peer } = await handshake(client);
    const audio = audioElement((element) =>
      element.muted ?
        Promise.resolve()
      : Promise.reject(Object.assign(new Error('needs a gesture'), { name: 'NotAllowedError' })),
    );
    audio.muted = false;
    client.attachAudio(audio);
    speakerTrackEvent(peer);
    await flush();
    expect(audio.muted).toBe(true);
    expect(audio.play).toHaveBeenCalledTimes(2);
    expect(onSpeakerBlocked).toHaveBeenCalledOnce();

    // A replacement track before the gesture plays muted and keeps waiting for it.
    speakerTrackEvent(peer);
    await flush();
    expect(audio.muted).toBe(true);
    expect(audio.play).toHaveBeenCalledTimes(3);

    // A key press grants the gesture the browser wanted and plays the sound.
    vi.mocked(audio.play).mockResolvedValue(undefined);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    await flush();
    expect(audio.muted).toBe(false);
    expect(audio.play).toHaveBeenCalledTimes(4);

    // A detached element stops waiting for one.
    vi.mocked(audio.play).mockImplementation((() => {
      return audio.muted ?
          Promise.resolve()
        : Promise.reject(Object.assign(new Error('needs a gesture'), { name: 'NotAllowedError' }));
    }) as () => Promise<void>);
    speakerTrackEvent(peer);
    await flush();
    expect(audio.muted).toBe(true);
    client.dispose();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    await flush();
    expect(audio.muted).toBe(true);
  });
  it('attaches a late Duo renderer to the retained inner track', async () => {
    const client = create();
    const { peer, socket } = await handshake(client, { foldSupported: true });
    peer.connected();
    const inner = peer.track('duo-inner');
    const video = document.createElement('video');
    client.attachVideo(video, 'inner');
    expect(attachVideoStream).toHaveBeenCalledWith(video, expect.any(Stream), expect.any(Function));
    expect((video.srcObject as unknown as Stream).getTracks()).toEqual(inner.getTracks());
    expect(socket.sent.find((m) => m.type === 'offer')).toMatchObject({ displayStreams: true });
    expect(client.getState().duo).toBe(true);
  });
  it('ignores a late termination probe after the caller stops the client', async () => {
    let resolve!: (value: boolean) => void;
    const client = create({
      platform: 'ios',
      autoReconnect: true,
      transport: {
        connect: () => new Socket('wss://proxy') as unknown as WebSocket,
        isTerminated: () =>
          new Promise((r) => {
            resolve = r;
          }),
      },
    });
    const { peer } = await handshake(client);
    peer.connected();
    peer.fail();
    client.stop();
    resolve(true);
    await flush();
    expect(client.getState().connection).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
  });
  it('cancels frame delivery on stop and releases the sink on dispose', async () => {
    const client = create();
    const present = vi.fn();
    const release = client.attachFrameSink({ present });
    const { peer } = await handshake(client);
    peer.connected();
    peer.track();
    const video = vi.mocked(attachVideoStream).mock.calls.at(-1)![0];
    Object.defineProperties(video, {
      readyState: { value: 2 },
      videoWidth: { value: 390 },
      videoHeight: { value: 844 },
    });
    video.dispatchEvent(new Event('loadeddata'));
    expect(present).toHaveBeenCalledWith(video, 390, 844, 'primary');
    client.stop();
    await flush();
    expect(vi.getTimerCount()).toBe(0);
    client.dispose();
    release();
    expect(video.srcObject).toBeNull();
  });
  it('reconnects through a fresh proxy socket and restores input', async () => {
    const connect = vi.fn(() => new Socket('wss://proxy') as unknown as WebSocket);
    const client = create({ platform: 'android', autoReconnect: true, transport: { connect } });
    const { socket, peer } = await handshake(client);
    peer.connected();
    peer.fail();
    await vi.advanceTimersByTimeAsync(1000);
    await flush();
    const replacement = Socket.sockets.at(-1)!;
    expect(replacement).not.toBe(socket);
    replacement.open();
    await flush();
    replacement.message({ type: 'rtcConfiguration', rtcConfiguration: { iceServers: [] } });
    await flush();
    const nextPeer = Peer.peers.at(-1)!;
    nextPeer.connected();
    client.pressButton('back');
    expect(peer.channel.send).not.toHaveBeenCalled();
    expect(nextPeer.channel.send).toHaveBeenCalledTimes(2);
    expect(connect).toHaveBeenCalledTimes(2);
    client.dispose();
    await flush();
    expect(vi.getTimerCount()).toBe(0);
  });
  it.each(['camera', 'microphone'])('releases a late %s permission result after disposal', async (kind) => {
    let resolve!: (stream: MediaStream) => void;
    const getUserMedia = vi.fn(
      () =>
        new Promise<MediaStream>((r) => {
          resolve = r;
        }),
    );
    vi.stubGlobal('navigator', { onLine: true, mediaDevices: { getUserMedia } });
    const client = create();
    const { socket, peer } = await handshake(client);
    peer.connected();
    socket.message({ type: kind === 'camera' ? 'cameraRequest' : 'microphoneRequest', active: true });
    await flush();
    expect(getUserMedia).toHaveBeenCalledOnce();
    client.dispose();
    const track = {
      kind: kind === 'camera' ? 'video' : 'audio',
      stop: vi.fn(),
    } as unknown as MediaStreamTrack;
    resolve(new Stream([track]) as unknown as MediaStream);
    await flush();
    expect(track.stop).toHaveBeenCalledOnce();
    expect(
      peer.transceivers
        .filter((t) => t.direction === 'sendonly')
        .every((t) => t.sender.replaceTrack.mock.calls.length === 0),
    ).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});

// Exercise the React adapter with the real core. Only browser media and the server are faked.
describe('RemoteControl compatibility', () => {
  let host: HTMLDivElement;
  let handle: ReturnType<typeof createRef<RemoteControlHandle>>;
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 100,
      bottom: 200,
      width: 100,
      height: 200,
      toJSON: () => ({}),
    });
    vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(100);
    vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(200);
    host = document.createElement('div');
    document.body.appendChild(host);
    mountedRoot = createRoot(host);
    handle = createRef<RemoteControlHandle>();
  });
  const render = async (props: Partial<RemoteControlProps> = {}) => {
    await act(async () =>
      mountedRoot!.render(
        createElement(RemoteControl, { url: 'wss://host/ios_test', token: 'secret', ref: handle, ...props }),
      ),
    );
  };
  const connect = async () => {
    let connection!: Awaited<ReturnType<typeof handshake>>;
    await act(async () => {
      connection = await handshake();
      connection.peer.connected();
      connection.peer.track();
      host.querySelector('video')!.dispatchEvent(new Event('loadedmetadata'));
      host.querySelector('video')!.dispatchEvent(new Event('loadeddata'));
    });
    return connection;
  };

  it.each([undefined, false])(
    'preserves the reconnect default and opt-out with autoReconnect=%s',
    async (autoReconnect) => {
      await render(autoReconnect === undefined ? {} : { autoReconnect });
      const { peer } = await connect();
      await act(async () => {
        peer.fail();
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(Socket.sockets).toHaveLength(autoReconnect === false ? 1 : 2);
      expect(host.querySelector('.rc-retry-button') !== null).toBe(autoReconnect === false);
    },
  );

  it.each(['ios', 'android'])('lets the page scroll over a %s watch-only stream', async (platform) => {
    await render({ url: `wss://host/${platform}_test`, watchOnly: true });
    const { peer } = await connect();
    const event = new WheelEvent('wheel', {
      clientX: 50,
      clientY: 100,
      deltaY: 20,
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      host.querySelector('.rc-container')!.dispatchEvent(event);
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(event.defaultPrevented).toBe(false);
    expect(peer.channel.send).not.toHaveBeenCalled();
  });

  it.each(['ios', 'android'])(
    'derives %s watch-only input and media restrictions from the token',
    async (platform) => {
      const token = `lim_st_header.${btoa(
        JSON.stringify({ scopes: [`${platform}:${platform}_test:watch`] }),
      )}.signature`;
      await render({
        url: `wss://host/${platform}_test`,
        token,
        watchOnly: false,
        microphoneEnabled: true,
        openUrl: 'myapp://ignored',
      });
      const { peer, socket } = await connect();
      handle.current!.sendKeyEvent({ type: 'keydown', code: 'Enter' });
      handle.current!.openUrl('myapp://ignored');
      expect(peer.channel.send).not.toHaveBeenCalled();
      expect(socket.sent.some((m) => m.type === 'openUrl')).toBe(false);
      expect(peer.transceivers.every((t) => t.direction === 'recvonly')).toBe(true);
      await expect(handle.current!.terminateApp('com.example.app')).rejects.toThrow('Device is watch-only');
    },
  );

  it('recomputes token restrictions when the token or target device changes', async () => {
    const token = `lim_st_header.${btoa(
      JSON.stringify({ scopes: ['ios:ios_test:watch', 'ios:ios_other:stream'] }),
    )}.signature`;
    await render({ token });
    const first = await connect();
    handle.current!.sendKeyEvent({ type: 'keydown', code: 'Enter' });
    expect(first.peer.channel.send).not.toHaveBeenCalled();
    await render({ token, url: 'wss://host/ios_other' });
    const second = await connect();
    handle.current!.sendKeyEvent({ type: 'keydown', code: 'Enter' });
    expect(second.peer.channel.send).toHaveBeenCalledOnce();
    await render({ token });
    const third = await connect();
    handle.current!.sendKeyEvent({ type: 'keydown', code: 'Enter' });
    expect(third.peer.channel.send).not.toHaveBeenCalled();
    await render({ token: 'opaque-interactive-token' });
    const fourth = await connect();
    handle.current!.sendKeyEvent({ type: 'keydown', code: 'Enter' });
    expect(fourth.peer.channel.send).toHaveBeenCalledOnce();
  });

  it('plays speaker audio muted until asked, reports refusals and never reconnects for it', async () => {
    const onSpeakerBlocked = vi.fn();
    const refuseSound = function (this: HTMLMediaElement) {
      return this.muted ?
          Promise.resolve()
        : Promise.reject(Object.assign(new Error('needs a gesture'), { name: 'NotAllowedError' }));
    };
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(refuseSound);
    await render({ onSpeakerBlocked });
    const first = await connect();
    await act(async () => {
      first.socket.message({ type: 'answer', sdp: 'v=0' });
      await flush();
    });
    expect(first.socket.sent.find((m) => m.type === 'offer')).toMatchObject({ speakerAudio: true });
    const video = host.querySelector('video')!;
    const audio = host.querySelector('audio')!;
    const track = { kind: 'audio', id: 'speaker0' } as MediaStreamTrack;
    await act(async () => {
      first.peer.ontrack?.({
        track,
        streams: [new Stream([track])],
        receiver: first.peer.transceivers[0].receiver,
      } as unknown as RTCTrackEvent);
      await flush();
    });
    expect((audio.srcObject as unknown as Stream).getTracks()).toEqual([track]);
    expect(audio.muted).toBe(true);

    // An unmute the browser accepts plays sound; the screen stays muted.
    play.mockResolvedValue(undefined);
    await render({ speakerMuted: false, onSpeakerBlocked });
    expect(audio.muted).toBe(false);
    expect(video.muted).toBe(true);
    expect(first.peer.close).not.toHaveBeenCalled();

    // One it refuses, such as a reconnect long after the click, goes muted.
    play.mockImplementation(refuseSound);
    await render({ speakerMuted: true, onSpeakerBlocked });
    await render({ speakerMuted: false, onSpeakerBlocked });
    await act(flush);
    expect(audio.muted).toBe(true);
    expect(onSpeakerBlocked).toHaveBeenCalledOnce();

    // The caller left it unmuted, so the next click anywhere brings the sound back.
    play.mockResolvedValue(undefined);
    await act(async () => {
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await flush();
    });
    expect(audio.muted).toBe(false);

    // A caller that mutes after a refusal keeps it muted through later clicks.
    play.mockImplementation(refuseSound);
    await render({ speakerMuted: true, onSpeakerBlocked });
    await render({ speakerMuted: false, onSpeakerBlocked });
    await act(flush);
    await render({ speakerMuted: true, onSpeakerBlocked });
    play.mockResolvedValue(undefined);
    await act(async () => {
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await flush();
    });
    expect(audio.muted).toBe(true);
    expect(onSpeakerBlocked).toHaveBeenCalledTimes(2);

    // Every mute change reaches limulator over the same connection.
    expect(first.socket.sent.filter((m) => m.type === 'speakerAudio').map((m) => m.enabled)).toEqual([
      true,
      false,
      true,
      false,
      true,
      false,
    ]);
    expect(first.peer.close).not.toHaveBeenCalled();
  });

  it('applies watchOnly through RemoteControl and reconnects when it changes', async () => {
    await render({ watchOnly: true, openUrl: 'myapp://ignored' });
    const first = await connect();
    handle.current!.sendKeyEvent({ type: 'keydown', code: 'Enter' });
    handle.current!.openUrl('myapp://ignored');
    expect(first.peer.channel.send).not.toHaveBeenCalled();
    expect(first.socket.sent.some((m) => m.type === 'openUrl')).toBe(false);
    const screenshot = handle.current!.screenshot();
    first.socket.message({ type: 'screenshotResult', id: first.socket.sent.at(-1)!.id, base64: 'cG5n' });
    await expect(screenshot).resolves.toEqual({ dataUri: 'data:image/png;base64,cG5n' });
    await render({ watchOnly: false });
    expect(first.peer.close).toHaveBeenCalled();
    const second = await connect();
    handle.current!.sendKeyEvent({ type: 'keydown', code: 'Enter' });
    expect(second.peer.channel.send).toHaveBeenCalledOnce();
  });

  it.each(['failed', 'terminated'] as const)(
    'preserves the video layout after an established stream becomes %s',
    async (state) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({ status: state === 'terminated' ? 404 : 200 })),
      );
      await render({ autoReconnect: false });
      const { peer } = await connect();
      const video = host.querySelector('video')!;
      expect(video.classList.contains('rc-video-loading')).toBe(false);
      await act(async () => {
        peer.fail();
        await flush();
      });
      expect(host.querySelector(state === 'failed' ? '.rc-retry-button' : '.rc-terminated')).not.toBeNull();
      expect(video.classList.contains('rc-video-loading')).toBe(false);
      await act(async () => handle.current!.reconnect());
      expect(video.classList.contains('rc-video-loading')).toBe(true);
      await connect();
      expect(video.classList.contains('rc-video-loading')).toBe(false);
    },
  );

  it('keeps the initial loading placeholder if failure occurs before any video frame', async () => {
    await render({ autoReconnect: false });
    await act(async () => {
      const { peer } = await handshake();
      peer.connected();
      peer.fail();
      await flush();
    });
    expect(host.querySelector('.rc-retry-button')).not.toBeNull();
    expect(host.querySelector('video')!.classList.contains('rc-video-loading')).toBe(true);
  });

  it('keeps a running tablet framed when Suspense reveals it after a rotation', async () => {
    const width = vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1280);
    const height = vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(800);
    const control = createElement(RemoteControl, {
      url: 'wss://host/android_tablet',
      token: 'secret',
      assets: { android: { tabletFrame: '/portrait.svg', tabletFrameLandscape: '/landscape.svg' } },
    });
    const pending = new Promise(() => {});
    function Sibling({ hidden }: { hidden: boolean }) {
      if (hidden) throw pending;
      return null;
    }
    const renderBoundary = async (hidden: boolean) => {
      await act(async () => {
        mountedRoot!.render(
          createElement(Suspense, { fallback: null }, control, createElement(Sibling, { hidden })),
        );
      });
    };
    await renderBoundary(false);
    await connect();
    const video = host.querySelector('video')!;
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/landscape.svg');
    await renderBoundary(true);
    width.mockReturnValue(800);
    height.mockReturnValue(1280);
    video.dispatchEvent(new Event('resize'));
    await renderBoundary(false);
    expect(host.querySelector('video')).toBe(video);
    expect(video.classList.contains('rc-video-loading')).toBe(false);
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/portrait.svg');
  });

  it('keeps tablet-only artwork through reconnects and drops it when switching to a phone', async () => {
    vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockImplementation(function (
      this: HTMLVideoElement,
    ) {
      return this.srcObject ? 1280 : 0;
    });
    vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockImplementation(function (
      this: HTMLVideoElement,
    ) {
      return this.srcObject ? 800 : 0;
    });
    const assets = { android: { tabletFrameLandscape: '/tablet.svg' } };
    await render({ url: 'wss://host/android_tablet', assets });
    await connect();
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/tablet.svg');
    await render({ url: 'wss://host/android_tablet', assets, watchOnly: true });
    await act(async () => {
      host.querySelector('video')!.dispatchEvent(new Event('resize'));
    });
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/tablet.svg');
    await connect();
    await render({ url: 'wss://host/android_phone', assets });
    expect(host.querySelector('img')).toBeNull();
  });

  it.each([true, false])(
    'clears cached dimensions when switching instances with frames=%s',
    async (framed) => {
      let width = 1920;
      let height = 1200;
      vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockImplementation(() => width);
      vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockImplementation(() => height);
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(250);
      const assets =
        framed ?
          {
            android: {
              frame: '/phone.svg',
              frameLandscape: '/phone-landscape.svg',
              tabletFrame: '/tablet.svg',
              tabletFrameLandscape: '/tablet-landscape.svg',
            },
          }
        : undefined;
      await render({ url: 'wss://host/android_tablet', assets });
      const { peer } = await connect();
      const video = host.querySelector('video')!;
      await act(async () => {
        peer.fail();
        width = height = 0;
        video.dispatchEvent(new Event('resize'));
      });
      expect(video.style.aspectRatio).toBe('1920 / 1200');
      await render({ url: 'wss://host/android_phone', assets });
      expect(video.style.aspectRatio).toBe('');
      expect(video.style.containIntrinsicSize).toBe('');
      expect(video.classList.contains('rc-video-loading')).toBe(true);
      if (framed) expect(host.querySelector('img')!.getAttribute('src')).toBe('/phone.svg');
      width = 400;
      height = 800;
      await connect();
      if (framed) expect(video.style.aspectRatio).toBe('400 / 800');
    },
  );

  it.each(['ios-framed', 'android-tablet', 'frameless'] as const)(
    'preserves %s geometry when clearing the stream resets its intrinsic dimensions',
    async (viewer) => {
      let width = viewer === 'android-tablet' ? 1920 : 800;
      let height = viewer === 'android-tablet' ? 1200 : 400;
      vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockImplementation(() => width);
      vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockImplementation(() => height);
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(250);
      const assets = {
        frame: '/portrait.svg',
        frameLandscape: '/landscape.svg',
        tabletFrame: '/tablet.svg',
        tabletFrameLandscape: '/tablet-landscape.svg',
      };
      await render({
        autoReconnect: false,
        url: `wss://host/${viewer === 'android-tablet' ? 'android' : 'ios'}_test`,
        assets: viewer === 'frameless' ? undefined : { ios: assets, android: assets },
      });
      const { peer } = await connect();
      const video = host.querySelector('video')!;
      const image = host.querySelector('img');
      const aspectRatio = `${width} / ${height}`;
      const intrinsicSize = `${width}px ${height}px`;
      if (image)
        expect(image.getAttribute('src')).toBe(
          viewer === 'android-tablet' ? '/tablet-landscape.svg' : '/landscape.svg',
        );
      const styleBefore = video.getAttribute('style');
      await act(async () => {
        peer.fail();
        width = height = 0;
        video.dispatchEvent(new Event('resize'));
        await flush();
      });
      expect(video.srcObject).toBeNull();
      expect(video.classList.contains('rc-video-loading')).toBe(false);
      expect(video.style.aspectRatio).toBe(aspectRatio);
      if (image) {
        expect(image.getAttribute('src')).toBe(
          viewer === 'android-tablet' ? '/tablet-landscape.svg' : '/landscape.svg',
        );
        expect(video.getAttribute('style')).toBe(styleBefore);
      } else {
        expect(video.style.contain).toBe('size');
        expect(video.style.containIntrinsicSize).toBe(intrinsicSize);
      }
      await act(async () => handle.current!.reconnect());
      width = 400;
      height = 800;
      await connect();
      if (image) {
        expect(image.getAttribute('src')).toBe('/portrait.svg');
        expect(video.style.aspectRatio).toBe('400 / 800');
      } else expect(video.style.contain).toBe('');
    },
  );

  it('clears an existing inspector once when replacing the device, but emits no initial empty snapshot', async () => {
    const onAxSnapshotChange = vi.fn();
    await render({ inspectMode: true, onAxSnapshotChange });
    expect(onAxSnapshotChange).not.toHaveBeenCalled();
    const { socket } = await connect();
    await act(async () => {
      respondWithTree(socket);
      await flush();
    });
    expect(host.querySelector('[data-ax-id]')).not.toBeNull();
    onAxSnapshotChange.mockClear();
    await render({ url: 'wss://host/ios_replacement', inspectMode: true, onAxSnapshotChange });
    expect(onAxSnapshotChange.mock.calls).toEqual([[null]]);
    expect(host.querySelector('[data-ax-id]')).toBeNull();
    await connect();
    await render({ url: 'wss://host/ios_replacement', inspectMode: false, onAxSnapshotChange });
    expect(onAxSnapshotChange.mock.calls).toEqual([[null]]);
  });

  it('does not read the clipboard after the control channel closes', async () => {
    const readText = vi.fn(async () => 'hello');
    vi.stubGlobal('navigator', { onLine: true, clipboard: { readText } });
    await render();
    const { peer } = await connect();
    await act(async () => {
      peer.channel.readyState = 'closed';
      peer.channel.onclose!();
      const video = host.querySelector('video')!;
      video.focus();
      video.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', ctrlKey: true, bubbles: true }),
      );
      await flush();
    });
    expect(readText).not.toHaveBeenCalled();
    expect(peer.channel.send).not.toHaveBeenCalled();
  });

  it('clears rendered inspector boxes and callbacks when the connection drops', async () => {
    const onAxSnapshotChange = vi.fn();
    await render({ autoReconnect: false, inspectMode: true, onAxSnapshotChange });
    const { socket, peer } = await connect();
    await act(async () => {
      respondWithTree(socket);
      await flush();
      vi.runAllTicks();
    });
    expect(host.querySelector('[data-ax-id="continue"]')).not.toBeNull();
    await act(async () => {
      handle.current!.setInspectHighlight(handle.current!.getAxSnapshot()!.elements[0]);
      handle.current!.setInspectSelection(handle.current!.getAxSnapshot()!.elements[0]);
    });
    expect(host.querySelector('[data-selected="true"]')).not.toBeNull();
    await act(async () => {
      peer.fail();
      await flush();
      vi.runAllTicks();
    });
    expect(host.querySelector('[data-ax-id]')).toBeNull();
    expect(handle.current!.getAxSnapshot()).toBeNull();
    expect(onAxSnapshotChange).toHaveBeenLastCalledWith(null);
    expect(host.querySelector('.rc-retry-button')).not.toBeNull();
  });

  // Hosts that re-read an instance receive a new token each time. The stream
  // must keep playing, and only its next connection needs the new value.
  it('keeps the stream across a token change and reconnects with the latest token', async () => {
    await render();
    const first = await connect();
    const sessionId = first.socket.sent.find(
      (message) => message.type === 'requestRtcConfiguration',
    )!.sessionId;
    await render({ token: 'second-token' });
    await render({ token: 'third-token' });
    expect(Socket.sockets).toHaveLength(1);
    expect(first.peer.close).not.toHaveBeenCalled();
    await act(async () => handle.current!.reconnect());
    const second = await connect();
    expect(new URL(second.socket.url).searchParams.get('token')).toBe('third-token');
    expect(second.socket.sent.find((message) => message.type === 'requestRtcConfiguration')!.sessionId).toBe(
      sessionId,
    );
  });

  it('preserves the session ID across client recreation without a token change', async () => {
    await render();
    const first = await connect();
    const sessionId = first.socket.sent.find(
      (message) => message.type === 'requestRtcConfiguration',
    )!.sessionId;
    const onTrace = vi.fn();
    const changes: Partial<RemoteControlProps>[] = [
      { onTrace },
      // Only the Duo reaches the stream; other models change just the frame.
      { onTrace, deviceModel: 'iphone-duo' },
      { onTrace, deviceModel: 'iphone-duo', url: 'wss://host/ios_other' },
    ];
    for (const props of changes) {
      await render(props);
      const next = await connect();
      expect(next.socket.sent.find((message) => message.type === 'requestRtcConfiguration')!.sessionId).toBe(
        sessionId,
      );
    }
    expect(Socket.sockets).toHaveLength(4);
  });

  it('uses the caller session ID and reconnects when it changes', async () => {
    await render({ sessionId: 'first-session' });
    const first = await connect();
    expect(first.socket.sent.find((message) => message.type === 'requestRtcConfiguration')!.sessionId).toBe(
      'first-session',
    );
    await render({ sessionId: 'second-session' });
    const second = await connect();
    expect(second.socket.sent.find((message) => message.type === 'requestRtcConfiguration')!.sessionId).toBe(
      'second-session',
    );
  });

  it('uses updated URL and accessibility polling options on manual retry', async () => {
    await render({ token: 'new-token', openUrl: 'myapp://second' });
    const first = await connect();
    const sessionId = first.socket.sent.find(
      (message) => message.type === 'requestRtcConfiguration',
    )!.sessionId;
    await render({ token: 'new-token', openUrl: 'myapp://third', inspectMode: true, axPollIntervalMs: 500 });
    expect(Socket.sockets).toHaveLength(1);
    await act(async () => handle.current!.reconnect());
    const third = await connect();
    expect(third.socket.sent.find((message) => message.type === 'openUrl')).toMatchObject({
      url: 'myapp://third',
      sessionId,
    });
    await act(async () => {
      respondWithTree(third.socket);
      await flush();
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(third.socket.sent.filter((message) => message.type === 'elementTree')).toHaveLength(2);
  });

  it('preserves playback measurements and the connection across prop and callback changes', async () => {
    const onPlaybackStats = vi.fn();
    await render({ onPlaybackStats });
    const { peer } = await connect();
    await act(async () => {
      peer.connectionState = 'connected';
      peer.dispatchEvent(new Event('connectionstatechange'));
    });
    const next = vi.fn();
    await render({
      onPlaybackStats: next,
      jitterBufferTargetMs: 0,
      microphoneEnabled: true,
      inspectMode: 'hover-only',
      autoReconnect: true,
    });
    expect(Peer.peers).toHaveLength(1);
    expect(peer.getStats).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(next.mock.lastCall![0]).toMatchObject({
      requestedTargetMs: 0,
      video: [{ fps: 50, intervalMs: 2000 }],
    });
    expect(onPlaybackStats).toHaveBeenCalledTimes(1);
  });

  it.each(['ios', 'android'])(
    'retains %s keyboard shortcuts, paste, touch, and wheel input',
    async (platform) => {
      vi.stubGlobal('navigator', { onLine: true, clipboard: { readText: vi.fn(async () => 'hello') } });
      await render({ url: `wss://host/${platform}_test` });
      const { peer } = await connect();
      const video = host.querySelector('video')!;
      const container = host.querySelector('.rc-container')!;
      await act(async () => {
        video.focus();
        video.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'm', code: 'KeyM', ctrlKey: true, bubbles: true }),
        );
        video.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', ctrlKey: true, bubbles: true }),
        );
        await flush();
      });
      let messages = peer.channel.send.mock.calls.map(([buffer]) => new DataView(buffer));
      expect(messages.map((message) => message.getUint8(0))).toEqual([
        CONTROL_MSG_TYPE.INJECT_KEYCODE,
        CONTROL_MSG_TYPE.INJECT_KEYCODE,
        CONTROL_MSG_TYPE.SET_CLIPBOARD,
      ]);
      expect(new TextDecoder().decode(peer.channel.send.mock.calls[2][0].slice(14))).toBe('hello');
      peer.channel.send.mockClear();
      await act(async () => {
        container.dispatchEvent(
          new MouseEvent('mousedown', { clientX: 25, clientY: 50, bubbles: true, buttons: 1 }),
        );
        container.dispatchEvent(new MouseEvent('mouseup', { clientX: 25, clientY: 50, bubbles: true }));
      });
      messages = peer.channel.send.mock.calls.map(([buffer]) => new DataView(buffer));
      expect(messages.map((message) => message.getUint8(1))).toEqual([0, 1]);
      expect(messages[0].getInt32(10, true)).toBe(25);
      expect(messages[0].getInt32(14, true)).toBe(50);
      peer.channel.send.mockClear();
      await act(async () => {
        container.dispatchEvent(
          new WheelEvent('wheel', { clientX: 50, clientY: 100, deltaY: 20, bubbles: true, cancelable: true }),
        );
        await vi.advanceTimersByTimeAsync(300);
      });
      messages = peer.channel.send.mock.calls.map(([buffer]) => new DataView(buffer));
      expect(messages.every((message) => message.getUint8(0) === CONTROL_MSG_TYPE.INJECT_TOUCH_EVENT)).toBe(
        true,
      );
      expect(messages.map((message) => message.getUint8(1))).toEqual([0, 2, 1]);
    },
  );

  it('lifts a drag released over the iPhone SE home button, and the button presses home on a click or tap', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'clientWidth', 'get').mockReturnValue(429);
    vi.spyOn(HTMLImageElement.prototype, 'clientHeight', 'get').mockReturnValue(889);
    await render({ deviceModel: 'iphone-se', assets: defaultRemoteControlAssets });
    const { peer } = await connect();
    const container = host.querySelector('.rc-container')!;
    const home = host.querySelector('button[aria-label="Home"]')!;
    const sent = () => peer.channel.send.mock.calls.map(([buffer]) => new DataView(buffer));

    peer.channel.send.mockClear();
    await act(async () => {
      container.dispatchEvent(
        new MouseEvent('mousedown', { clientX: 25, clientY: 50, bubbles: true, buttons: 1 }),
      );
      home.dispatchEvent(new MouseEvent('mouseup', { clientX: 25, clientY: 190, bubbles: true }));
    });
    expect(sent().map((message) => message.getUint8(0))).toEqual([
      CONTROL_MSG_TYPE.INJECT_TOUCH_EVENT,
      CONTROL_MSG_TYPE.INJECT_TOUCH_EVENT,
    ]);
    expect(sent().map((message) => message.getUint8(1))).toEqual([0, 1]);

    peer.channel.send.mockClear();
    await act(async () => {
      home.dispatchEvent(
        new MouseEvent('mousedown', { clientX: 25, clientY: 190, bubbles: true, buttons: 1 }),
      );
      home.dispatchEvent(new MouseEvent('mouseup', { clientX: 25, clientY: 190, bubbles: true }));
      home.dispatchEvent(new MouseEvent('click', { clientX: 25, clientY: 190, bubbles: true }));
    });
    // Only the home key's press and release, no touch on the screen.
    expect(sent().map((message) => message.getUint8(0))).toEqual([
      CONTROL_MSG_TYPE.INJECT_KEYCODE,
      CONTROL_MSG_TYPE.INJECT_KEYCODE,
    ]);

    // A tap presses home once and cancels the click the browser would synthesize after it.
    peer.channel.send.mockClear();
    const touchEnd = new TouchEvent('touchend', { bubbles: true, cancelable: true });
    await act(async () => {
      home.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true }));
      home.dispatchEvent(touchEnd);
    });
    expect(touchEnd.defaultPrevented).toBe(true);
    expect(sent().map((message) => message.getUint8(0))).toEqual([
      CONTROL_MSG_TYPE.INJECT_KEYCODE,
      CONTROL_MSG_TYPE.INJECT_KEYCODE,
    ]);
  });

  it.each(['ios', 'android'])('retains %s Alt-drag pinch gestures', async (platform) => {
    await render({ url: `wss://host/${platform}_test` });
    const { peer } = await connect();
    const container = host.querySelector('.rc-container')!;
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', code: 'AltLeft', altKey: true }));
      container.dispatchEvent(
        new MouseEvent('mousedown', { clientX: 25, clientY: 50, buttons: 1, altKey: true, bubbles: true }),
      );
      container.dispatchEvent(
        new MouseEvent('mousemove', { clientX: 20, clientY: 40, buttons: 1, altKey: true, bubbles: true }),
      );
      container.dispatchEvent(
        new MouseEvent('mouseup', { clientX: 20, clientY: 40, altKey: true, bubbles: true }),
      );
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', code: 'AltLeft' }));
    });
    const messages = peer.channel.send.mock.calls.map(([buffer]) => new DataView(buffer));
    const touchType =
      platform === 'ios' ?
        CONTROL_MSG_TYPE.INJECT_TWO_FINGER_TOUCH_EVENT
      : CONTROL_MSG_TYPE.INJECT_TOUCH_EVENT;
    const touches = messages.filter((message) => message.getUint8(0) === touchType);
    expect(touches.map((message) => message.getUint8(1))).toEqual(
      platform === 'ios' ? [0, 2, 1] : [0, 0, 2, 2, 1, 1],
    );
  });

  it('retains camera demand and manual microphone forwarding without recapturing on unrelated prop changes', async () => {
    const mic = { kind: 'audio', label: 'Microphone', stop: vi.fn() };
    const camera = {
      kind: 'video',
      label: 'Camera',
      readyState: 'live',
      stop: vi.fn(),
      getSettings: () => ({ width: 1280, height: 720, frameRate: 30 }),
    };
    const getUserMedia = vi.fn(
      async (constraints: MediaStreamConstraints) =>
        new Stream([constraints.audio ? mic : camera] as MediaStreamTrack[]),
    );
    vi.stubGlobal('navigator', { onLine: true, mediaDevices: { getUserMedia } });
    const onMicrophoneStateChange = vi.fn();
    const onCameraDemandChange = vi.fn();
    await render({ onMicrophoneStateChange, onCameraDemandChange });
    const { socket, peer } = await connect();
    await render({ microphoneEnabled: true, onMicrophoneStateChange, onCameraDemandChange });
    expect(onMicrophoneStateChange).toHaveBeenLastCalledWith({ active: true, label: 'Microphone' });
    await act(async () => {
      socket.message({ type: 'cameraRequest', active: true, facingMode: 'user' });
      await flush();
    });
    expect(onCameraDemandChange).toHaveBeenLastCalledWith(
      true,
      true,
      expect.objectContaining({ width: 1280, height: 720 }),
    );
    const cameraSender = peer.transceivers.find(
      (t) => t.direction === 'sendonly' && t.receiver.track.kind === 'video',
    ).sender;
    cameraSender.getStats = vi.fn(async () => new Map());
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(cameraSender.getStats).not.toHaveBeenCalled();
    const onCameraStats = vi.fn();
    await render({
      microphoneEnabled: true,
      inspectMode: 'hover-only',
      jitterBufferTargetMs: 20,
      onMicrophoneStateChange,
      onCameraDemandChange,
      onCameraStats,
    });
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(cameraSender.getStats).toHaveBeenCalledOnce();
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(
      peer.transceivers
        .filter((t) => t.direction === 'sendonly')
        .map((t) => t.sender.replaceTrack.mock.lastCall[0]),
    ).toEqual([camera, mic]);
    await act(async () => {
      peer.fail();
      await flush();
    });
    expect(mic.stop).toHaveBeenCalledOnce();
    expect(camera.stop).toHaveBeenCalledOnce();
    expect(onMicrophoneStateChange).toHaveBeenLastCalledWith({ active: false });
  });

  it('keeps screenshot, app termination, URL, and keyboard commands available through the ref', async () => {
    await render();
    const { socket, peer } = await connect();
    handle.current!.openUrl('myapp://home');
    expect(socket.sent.at(-1)).toMatchObject({ type: 'openUrl', url: 'myapp://home' });
    handle.current!.sendKeyEvent({ type: 'keydown', code: 'Enter' });
    expect(peer.channel.send).toHaveBeenCalledOnce();
    const screenshot = handle.current!.screenshot();
    socket.message({ type: 'screenshotResult', id: socket.sent.at(-1)!.id, base64: 'cG5n' });
    await expect(screenshot).resolves.toEqual({ dataUri: 'data:image/png;base64,cG5n' });
    const terminate = handle.current!.terminateApp('com.example.app');
    socket.message({ type: 'terminateAppResult', id: socket.sent.at(-1)!.id });
    await expect(terminate).resolves.toBeUndefined();
  });
});
