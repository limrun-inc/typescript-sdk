import * as crypto from 'crypto';
import * as net from 'net';
import { WebSocket } from 'ws';
import { nodeProxyTransport } from './internal/proxy-transport';
import { bearer, type TokenSource } from './token-source';

/** How long a local client may keep its side open after it was sent everything. */
const CLOSE_WAIT_MS = 5_000;

/**
 * Controls the verbosity of logging in the tunnel
 */
export type LogLevel = 'none' | 'error' | 'warn' | 'info' | 'debug';

/**
 * Connection state of the tunnel
 */
export type TunnelConnectionState = 'connecting' | 'connected' | 'disconnected' | 'reconnecting';

/**
 * Callback function for tunnel connection state changes
 */
export type TunnelConnectionStateCallback = (state: TunnelConnectionState) => void;

/**
 * Tunnel mode for TCP connections.
 * - 'singleton': Single TCP connection forwarded to WebSocket (default)
 * - 'multiplexed': Multiple TCP connections multiplexed over a single WebSocket
 */
export type TunnelMode = 'singleton' | 'multiplexed';

export interface Tunnel {
  address: {
    address: string;
    port: number;
  };
  close: () => void;
  /**
   * Get current WebSocket connection state
   */
  getConnectionState: () => TunnelConnectionState;
  /**
   * Register callback for WebSocket connection state changes
   * @returns A function to unregister the callback
   */
  onConnectionStateChange: (callback: TunnelConnectionStateCallback) => () => void;
}

export interface ReverseTunnel {
  remoteAddress: {
    address: string;
    port: number;
  };
  close: () => void;
  getConnectionState: () => TunnelConnectionState;
  onConnectionStateChange: (callback: TunnelConnectionStateCallback) => () => void;
}

export interface TcpTunnelOptions {
  /**
   * Maximum number of reconnection attempts
   * @default 6
   */
  maxReconnectAttempts?: number;
  /**
   * Initial reconnection delay in milliseconds
   * @default 1000
   */
  reconnectDelay?: number;
  /**
   * Maximum reconnection delay in milliseconds
   * @default 30000
   */
  maxReconnectDelay?: number;
  /**
   * Controls logging verbosity
   * @default 'info'
   */
  logLevel?: LogLevel;
  /**
   * Tunnel mode for handling TCP connections
   * - 'singleton': Single TCP connection forwarded to WebSocket (default)
   * - 'multiplexed': Multiple TCP connections multiplexed over a single WebSocket,
   *                  each packet prefixed with a 4-byte connection ID
   * @default 'singleton'
   */
  mode?: TunnelMode;
}

export interface ReverseTcpTunnelOptions {
  /**
   * Hostname or IP address of the user-local service.
   * @default '127.0.0.1'
   */
  localHost?: string;
  /**
   * Port of the user-local service.
   */
  localPort: number;
  /**
   * Controls logging verbosity
   * @default 'info'
   */
  logLevel?: LogLevel;
  /**
   * Maximum concurrent remote TCP connections.
   * @default 64
   */
  maxConnections?: number;
  /**
   * Maximum bytes buffered per connection while the local TCP connect is pending.
   * @default 16777216
   */
  maxPendingBytesPerConnection?: number;
  /**
   * Maximum bytes queued in the WebSocket before local reads pause. Bounds
   * memory when the local service produces data faster than the tunnel drains.
   * @default 4194304
   */
  maxBufferedBytes?: number;
  /**
   * Local TCP connect timeout in milliseconds.
   * @default 10000
   */
  connectTimeoutMs?: number;
}

/**
 * Starts a persistent TCP → WebSocket proxy.
 *
 * The function creates a local TCP server that listens on an ephemeral port on
 * 127.0.0.1. When a TCP client connects, it forwards all traffic between that
 * client and `remoteURL` through an authenticated WebSocket. The server remains
 * active even after the client disconnects, allowing reconnection without
 * recreating the tunnel.
 *
 * @param remoteURL Remote WebSocket endpoint (e.g. wss://example.com/instance)
 * @param token     Bearer token sent as `Authorization` header, or a function that
 *                  returns the current one, called for every connect and reconnect
 * @param hostname  Optional IP address to listen on. Default is 127.0.0.1
 * @param port      Optional port number to listen on. Default is to ask Node.js
 *                  to find an available non-privileged port.
 * @param options   Optional reconnection configuration
 */
export async function startTcpTunnel(
  remoteURL: string,
  token: string | TokenSource,
  hostname: string,
  port: number,
  options?: TcpTunnelOptions,
): Promise<Tunnel> {
  const mode = options?.mode ?? 'singleton';

  if (mode === 'multiplexed') {
    return startMultiplexedTcpTunnel(remoteURL, token, hostname, port, options);
  }

  return startSingletonTcpTunnel(remoteURL, token, hostname, port, options);
}

/**
 * Starts a reverse TCP tunnel for client-first protocols.
 *
 * The remote endpoint accepts TCP connections near the simulator and sends them
 * through `remoteURL` as multiplexed WebSocket frames. For each remote connID,
 * this client opens a TCP connection to `localHost:localPort` after the first
 * payload arrives, then pipes bytes in both directions.
 */
export async function startReverseTcpTunnel(
  remoteURL: string,
  token: string | TokenSource,
  options: ReverseTcpTunnelOptions,
): Promise<ReverseTunnel> {
  assertPort(options.localPort, 'localPort', 1, 65535);

  const localHost = options.localHost ?? '127.0.0.1';
  const localPort = options.localPort;
  const logLevel = options.logLevel ?? 'info';
  const maxConnections = options.maxConnections ?? 64;
  const maxPendingBytesPerConnection = options.maxPendingBytesPerConnection ?? 16 * 1024 * 1024;
  const maxBufferedBytes = options.maxBufferedBytes ?? 4 * 1024 * 1024;
  // Hysteresis: resume well below the pause threshold to avoid flapping.
  const resumeBelowBufferedBytes = maxBufferedBytes / 4;
  const connectTimeoutMs = options.connectTimeoutMs ?? 10_000;
  const authorization = await bearer(token);

  const logger = {
    debug: (...args: any[]) => {
      if (logLevel === 'debug') console.log('[ReverseTunnel]', ...args);
    },
    info: (...args: any[]) => {
      if (logLevel === 'info' || logLevel === 'debug') console.log('[ReverseTunnel]', ...args);
    },
    warn: (...args: any[]) => {
      if (logLevel === 'warn' || logLevel === 'info' || logLevel === 'debug')
        console.warn('[ReverseTunnel]', ...args);
    },
    error: (...args: any[]) => {
      if (logLevel !== 'none') console.error('[ReverseTunnel]', ...args);
    },
  };

  return new Promise((resolve, reject) => {
    const connections: Map<number, net.Socket> = new Map();
    const connecting: Set<number> = new Set();
    const pendingPerConn: Map<number, Buffer[]> = new Map();
    const pendingBytesPerConn: Map<number, number> = new Map();
    const connectTimers: Map<number, NodeJS.Timeout> = new Map();
    const recentlyClosedConnIds: Map<number, NodeJS.Timeout> = new Map();
    const stateChangeCallbacks: Set<TunnelConnectionStateCallback> = new Set();

    let ws: WebSocket | undefined;
    let pingInterval: NodeJS.Timeout | undefined;
    let intentionalDisconnect = false;
    let connectionState: TunnelConnectionState = 'connecting';
    let hasResolved = false;
    let remoteAddress: ReverseTunnel['remoteAddress'] | undefined;
    // The WebSocket is shared by all connections, so backpressure is tunnel-wide.
    let pausedForBackpressure = false;

    const updateConnectionState = (newState: TunnelConnectionState): void => {
      if (connectionState !== newState) {
        connectionState = newState;
        logger.debug(`Connection state changed to: ${newState}`);
        stateChangeCallbacks.forEach((callback) => {
          try {
            callback(newState);
          } catch (err) {
            logger.error('Error in connection state callback:', err);
          }
        });
      }
    };

    const sendCloseSignal = (connId: number): void => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        // The drain check on completion keeps resume reachable even when the
        // last frames in the queue are close signals rather than data.
        ws.send(encodeConnectionHeader(connId), () => resumeIfDrained());
      }
    };

    const pauseForBackpressure = (): void => {
      if (pausedForBackpressure) return;
      pausedForBackpressure = true;
      logger.debug('WebSocket send buffer full, pausing local reads');
      for (const socket of connections.values()) {
        if (!socket.destroyed) socket.pause();
      }
    };

    // Called from ws.send completion callbacks. Sends and callbacks are 1:1
    // and pausing happens after at least one send is queued, so the callback
    // that observes a drained buffer is guaranteed to exist; no polling needed.
    const resumeIfDrained = (): void => {
      if (!pausedForBackpressure) return;
      if (!ws || ws.bufferedAmount >= resumeBelowBufferedBytes) return;
      pausedForBackpressure = false;
      logger.debug('WebSocket send buffer drained, resuming local reads');
      for (const socket of connections.values()) {
        if (!socket.destroyed) socket.resume();
      }
    };

    const markRecentlyClosed = (connId: number): void => {
      const existingTimer = recentlyClosedConnIds.get(connId);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }
      const timer = setTimeout(() => {
        recentlyClosedConnIds.delete(connId);
      }, 30_000);
      timer.unref();
      recentlyClosedConnIds.set(connId, timer);
    };

    const removeConnection = (connId: number, sendClose: boolean, graceful = false): void => {
      const socket = connections.get(connId);
      const connectTimer = connectTimers.get(connId);
      connections.delete(connId);
      connecting.delete(connId);
      pendingPerConn.delete(connId);
      pendingBytesPerConn.delete(connId);
      connectTimers.delete(connId);
      markRecentlyClosed(connId);
      if (connectTimer) {
        clearTimeout(connectTimer);
      }
      if (sendClose) {
        sendCloseSignal(connId);
      }
      if (socket && !socket.destroyed) {
        if (graceful) {
          socket.end();
          setTimeout(() => {
            if (!socket.destroyed) {
              socket.destroy();
            }
          }, 1_000).unref();
        } else {
          socket.destroy();
        }
      }
    };

    const closeAllConnections = (): void => {
      for (const connId of Array.from(connections.keys())) {
        removeConnection(connId, false);
      }
      pausedForBackpressure = false;
      connections.clear();
      connecting.clear();
      pendingPerConn.clear();
      pendingBytesPerConn.clear();
      for (const timer of recentlyClosedConnIds.values()) {
        clearTimeout(timer);
      }
      recentlyClosedConnIds.clear();
    };

    const cleanupWebSocket = (): void => {
      if (pingInterval) {
        clearInterval(pingInterval);
        pingInterval = undefined;
      }
      if (ws) {
        ws.removeAllListeners();
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(1000, 'close');
        }
        ws = undefined;
      }
    };

    const close = (): void => {
      intentionalDisconnect = true;
      cleanupWebSocket();
      closeAllConnections();
      updateConnectionState('disconnected');
    };

    const getConnectionState = (): TunnelConnectionState => {
      return connectionState;
    };

    const onConnectionStateChange = (callback: TunnelConnectionStateCallback): (() => void) => {
      stateChangeCallbacks.add(callback);
      return () => {
        stateChangeCallbacks.delete(callback);
      };
    };

    const resolveReady = (address: ReverseTunnel['remoteAddress']): void => {
      remoteAddress = address;
      hasResolved = true;
      resolve({
        remoteAddress,
        close,
        getConnectionState,
        onConnectionStateChange,
      });
    };

    const rejectStartup = (err: Error): void => {
      if (!hasResolved) {
        cleanupWebSocket();
        closeAllConnections();
        updateConnectionState('disconnected');
        reject(err);
      } else {
        logger.error(err.message);
      }
    };

    const flushPending = (connId: number, socket: net.Socket): void => {
      const connectTimer = connectTimers.get(connId);
      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimers.delete(connId);
      }
      const pending = pendingPerConn.get(connId) ?? [];
      pendingPerConn.delete(connId);
      pendingBytesPerConn.delete(connId);
      connecting.delete(connId);
      for (const payload of pending) {
        socket.write(payload);
      }
    };

    const connectLocal = (connId: number, firstPayload: Buffer): void => {
      // The current wire protocol has data and close frames, but no explicit
      // "remote TCP accepted" frame. Connect lazily on first payload, which fits
      // HTTP/WebSocket dev servers. Server-first protocols need a protocol
      // extension before this can behave like a transparent TCP forward.
      if (recentlyClosedConnIds.has(connId)) {
        logger.debug(`Ignoring payload for closed conn=${connId}`);
        return;
      }
      if (connections.size >= maxConnections) {
        logger.warn(`Rejecting reverse tunnel conn=${connId}: max connections reached`);
        sendCloseSignal(connId);
        markRecentlyClosed(connId);
        return;
      }
      if (firstPayload.length > maxPendingBytesPerConnection) {
        logger.warn(`Rejecting reverse tunnel conn=${connId}: initial payload exceeds pending byte limit`);
        sendCloseSignal(connId);
        markRecentlyClosed(connId);
        return;
      }

      pendingPerConn.set(connId, [firstPayload]);
      pendingBytesPerConn.set(connId, firstPayload.length);
      connecting.add(connId);

      const socket = net.createConnection({ host: localHost, port: localPort });
      // Self-heal a stale pause before applying it to the new socket.
      resumeIfDrained();
      if (pausedForBackpressure) {
        socket.pause();
      }
      connections.set(connId, socket);
      const connectTimer = setTimeout(() => {
        logger.error(`Local TCP connect timed out conn=${connId} after ${connectTimeoutMs}ms`);
        if (connections.has(connId)) {
          removeConnection(connId, true);
        }
      }, connectTimeoutMs);
      connectTimer.unref();
      connectTimers.set(connId, connectTimer);

      socket.on('connect', () => {
        logger.debug(`Connected conn=${connId} to ${localHost}:${localPort}`);
        flushPending(connId, socket);
      });

      const header = encodeConnectionHeader(connId);
      const onSent = (err?: Error): void => {
        if (err) {
          logger.error(`Failed to send conn=${connId} data: ${err.message}`);
        }
        resumeIfDrained();
      };
      socket.on('data', (chunk: Buffer) => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          const framed = Buffer.allocUnsafe(4 + chunk.length);
          header.copy(framed, 0);
          chunk.copy(framed, 4);
          ws.send(framed, onSent);
          if (!pausedForBackpressure && ws.bufferedAmount > maxBufferedBytes) {
            pauseForBackpressure();
          }
        }
      });

      socket.on('close', () => {
        logger.debug(`Local TCP connection closed conn=${connId}`);
        if (connections.has(connId)) {
          removeConnection(connId, true);
        }
      });

      socket.on('error', (err: Error) => {
        logger.error(`Local TCP connection error conn=${connId}: ${err.message}`);
        if (connections.has(connId)) {
          removeConnection(connId, true);
        }
      });
    };

    const handleBinaryFrame = (buffer: Buffer): void => {
      if (buffer.length < 4) {
        logger.error('Received binary frame shorter than 4 bytes; dropping');
        return;
      }

      const connId = decodeConnectionHeader(buffer);
      const payload = buffer.subarray(4);

      if (payload.length === 0) {
        logger.debug(`Received remote close for conn=${connId}`);
        removeConnection(connId, false, true);
        return;
      }
      if (recentlyClosedConnIds.has(connId)) {
        logger.debug(`Ignoring payload for closed conn=${connId}`);
        return;
      }

      const socket = connections.get(connId);
      if (!socket) {
        connectLocal(connId, payload);
        return;
      }

      if (connecting.has(connId)) {
        const pending = pendingPerConn.get(connId) ?? [];
        const pendingBytes = (pendingBytesPerConn.get(connId) ?? 0) + payload.length;
        if (pendingBytes > maxPendingBytesPerConnection) {
          logger.warn(`Closing reverse tunnel conn=${connId}: pending byte limit exceeded`);
          removeConnection(connId, true);
          return;
        }
        pending.push(payload);
        pendingPerConn.set(connId, pending);
        pendingBytesPerConn.set(connId, pendingBytes);
        return;
      }

      socket.write(payload);
    };

    const handleControlMessage = (data: any): void => {
      let parsed: any;
      try {
        parsed = JSON.parse(data.toString());
      } catch {
        rejectStartup(new Error(`Malformed reverse tunnel control message: ${data.toString()}`));
        return;
      }

      if (parsed.type === 'ready') {
        if (typeof parsed.remoteHost !== 'string' || typeof parsed.remotePort !== 'number') {
          rejectStartup(new Error(`Malformed reverse tunnel ready message: ${data.toString()}`));
          return;
        }
        logger.info(`Reverse tunnel ready: ${parsed.remoteHost}:${parsed.remotePort}`);
        updateConnectionState('connected');
        resolveReady({ address: parsed.remoteHost, port: parsed.remotePort });
        return;
      }

      if (parsed.type === 'error') {
        rejectStartup(new Error(parsed.message || 'Reverse tunnel failed to start'));
        return;
      }

      rejectStartup(new Error(`Unexpected reverse tunnel control message type: ${parsed.type}`));
    };

    const url = new URL(remoteURL);
    const proxyAgent = nodeProxyTransport.getWebSocketAgent(url.toString());
    ws = new WebSocket(url.toString(), {
      headers: { Authorization: authorization },
      ...(proxyAgent ? { agent: proxyAgent } : {}),
      perMessageDeflate: false,
    });

    ws.on('error', (err: Error) => {
      logger.error('WebSocket error:', err.message);
      rejectStartup(err);
    });

    ws.on('close', (code: number, reason: Buffer) => {
      if (pingInterval) {
        clearInterval(pingInterval);
        pingInterval = undefined;
      }
      logger.debug(`WebSocket disconnected (code=${code}, reason=${reason.toString()})`);
      closeAllConnections();
      updateConnectionState('disconnected');
      if (!intentionalDisconnect && !hasResolved) {
        rejectStartup(
          new Error(`Reverse tunnel WebSocket closed before ready: ${code} ${reason.toString()}`),
        );
      }
    });

    ws.on('open', () => {
      const socket = ws as WebSocket;
      logger.debug(`Connected WebSocket to ${url.toString()}`);
      pingInterval = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) {
          (socket as any).ping();
        }
      }, 30_000);
    });

    ws.on('message', (data: any, isBinary: boolean) => {
      if (!hasResolved) {
        if (isBinary) {
          rejectStartup(new Error('Received reverse tunnel binary frame before ready control message'));
          return;
        }
        handleControlMessage(data);
        return;
      }

      if (!isBinary) {
        logger.warn(`Ignoring unexpected reverse tunnel text message: ${data.toString()}`);
        return;
      }

      handleBinaryFrame(
        Buffer.isBuffer(data) ? data
        : Array.isArray(data) ? Buffer.concat(data)
        : Buffer.from(data),
      );
    });
  });
}

/**
 * Singleton mode: Single TCP connection forwarded to WebSocket
 */
async function startSingletonTcpTunnel(
  remoteURL: string,
  token: string | TokenSource,
  hostname: string,
  port: number,
  options?: TcpTunnelOptions,
): Promise<Tunnel> {
  const maxReconnectAttempts = options?.maxReconnectAttempts ?? 6;
  const reconnectDelay = options?.reconnectDelay ?? 1000;
  const maxReconnectDelay = options?.maxReconnectDelay ?? 30000;
  const logLevel = options?.logLevel ?? 'info';

  const logger = {
    debug: (...args: any[]) => {
      if (logLevel === 'debug') console.log('[Tunnel]', ...args);
    },
    info: (...args: any[]) => {
      if (logLevel === 'info' || logLevel === 'debug') console.log('[Tunnel]', ...args);
    },
    warn: (...args: any[]) => {
      if (logLevel === 'warn' || logLevel === 'info' || logLevel === 'debug')
        console.warn('[Tunnel]', ...args);
    },
    error: (...args: any[]) => {
      if (logLevel !== 'none') console.error('[Tunnel]', ...args);
    },
  };

  return new Promise((resolve, reject) => {
    const server = net.createServer();

    let ws: WebSocket | undefined;
    let pingInterval: NodeJS.Timeout | undefined;
    let reconnectTimeout: NodeJS.Timeout | undefined;
    let reconnectAttempts = 0;
    let intentionalDisconnect = false;
    let tcpSocket: net.Socket | undefined;
    let connectionState: TunnelConnectionState = 'connecting';
    let sessionId: string | undefined;
    let lastError: string | undefined;

    const stateChangeCallbacks: Set<TunnelConnectionStateCallback> = new Set();

    const updateConnectionState = (newState: TunnelConnectionState): void => {
      if (connectionState !== newState) {
        connectionState = newState;
        logger.debug(`Connection state changed to: ${newState}`);
        stateChangeCallbacks.forEach((callback) => {
          try {
            callback(newState);
          } catch (err) {
            logger.error('Error in connection state callback:', err);
          }
        });
      }
    };

    const cleanup = () => {
      if (reconnectTimeout) {
        clearTimeout(reconnectTimeout);
        reconnectTimeout = undefined;
      }
      if (pingInterval) {
        clearInterval(pingInterval);
        pingInterval = undefined;
      }
      if (ws) {
        ws.removeAllListeners();
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(1000, 'close');
        }
        ws = undefined;
      }
    };

    const close = () => {
      intentionalDisconnect = true;
      cleanup();
      updateConnectionState('disconnected');
      if (tcpSocket && !tcpSocket.destroyed) {
        tcpSocket.destroy();
      }
      if (server.listening) {
        server.close();
      }
    };

    const scheduleReconnect = (): void => {
      if (intentionalDisconnect) {
        logger.debug('Skipping reconnection (intentional disconnect)');
        return;
      }

      if (isNonRetryableError(lastError ?? '')) {
        logger.error(`Skipping reconnection (non-retryable error): ${lastError}`);
        return;
      }

      if (!tcpSocket || tcpSocket.destroyed) {
        logger.debug('Skipping reconnection (TCP socket closed)');
        return;
      }

      if (reconnectAttempts >= maxReconnectAttempts) {
        logger.error(
          `Max reconnection attempts (${maxReconnectAttempts}) reached. Closing tunnel.`,
          lastError ? `Last error: ${lastError}` : '',
        );
        close();
        return;
      }

      const currentDelay = Math.min(reconnectDelay * Math.pow(2, reconnectAttempts), maxReconnectDelay);

      reconnectAttempts++;
      logger.debug(`Scheduling reconnection attempt ${reconnectAttempts} in ${currentDelay}ms...`);
      updateConnectionState('reconnecting');

      reconnectTimeout = setTimeout(() => {
        logger.debug(`Attempting to reconnect (attempt ${reconnectAttempts})...`);
        setupWebSocket();
      }, currentDelay);
    };

    const setupWebSocket = async (): Promise<void> => {
      const client = tcpSocket;
      if (!client || client.destroyed) {
        logger.error('Cannot setup WebSocket: TCP socket is closed');
        return;
      }

      cleanup();
      updateConnectionState('connecting');

      let authorization: string;
      try {
        authorization = await bearer(token);
      } catch (err) {
        if (tcpSocket !== client || client.destroyed) return;
        lastError = err instanceof Error ? err.message : String(err);
        logger.error('Failed to get the instance token:', lastError);
        scheduleReconnect();
        return;
      }
      // Another client can have replaced this one while the token was on its way.
      if (tcpSocket !== client || client.destroyed) return;

      // Append sessionId as query parameter for server-side session persistence
      const url = new URL(remoteURL);
      if (sessionId) {
        url.searchParams.set('sessionId', sessionId);
      }

      const proxyAgent = nodeProxyTransport.getWebSocketAgent(url.toString());
      ws = new WebSocket(url.toString(), {
        headers: { Authorization: authorization },
        ...(proxyAgent ? { agent: proxyAgent } : {}),
        perMessageDeflate: false,
      });

      ws.on('error', (err: any) => {
        const errMessage = err.message || String(err);
        lastError = errMessage;
        logger.debug('WebSocket error:', errMessage);
      });

      ws.on('close', (code: number, reason: Buffer) => {
        if (pingInterval) {
          clearInterval(pingInterval);
          pingInterval = undefined;
        }

        const shouldReconnect =
          !intentionalDisconnect &&
          !isNonRetryableError(lastError ?? '') &&
          connectionState !== 'disconnected';
        updateConnectionState('disconnected');

        logger.debug(`WebSocket disconnected (code=${code}, reason=${reason.toString()})`);

        // Pause TCP socket to apply backpressure - TCP will handle buffering
        if (tcpSocket && !tcpSocket.destroyed && !tcpSocket.isPaused()) {
          logger.debug('Pausing TCP socket (applying backpressure)');
          tcpSocket.pause();
        }

        if (shouldReconnect && tcpSocket && !tcpSocket.destroyed) {
          scheduleReconnect();
        } else if (isNonRetryableError(lastError ?? '')) {
          // Close entire tunnel on non-retryable errors (not just TCP socket)
          // This prevents adb from reconnecting and triggering the same error
          logger.error(`Closing tunnel due to non-retryable error: ${lastError}`);
          close();
        }
      });

      ws.on('open', () => {
        const socket = ws as WebSocket;
        logger.debug('WebSocket connected');
        reconnectAttempts = 0;
        lastError = undefined;
        updateConnectionState('connected');

        pingInterval = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            (socket as any).ping();
          }
        }, 30_000);

        // Resume TCP socket - queued data will flow through
        if (tcpSocket && tcpSocket.isPaused()) {
          logger.debug('Resuming TCP socket (releasing backpressure)');
          tcpSocket.resume();
        }

        // TCP → WS: Forward data directly
        const onTcpData = (chunk: Buffer) => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(chunk);
          }
          // If WebSocket is not ready, data will queue in TCP buffers (backpressure)
        };

        // Remove old listener if exists and add new one
        tcpSocket!.removeListener('data', onTcpData);
        tcpSocket!.on('data', onTcpData);

        // WS → TCP
        socket.on('message', (data: any) => {
          if (tcpSocket && !tcpSocket.destroyed) {
            tcpSocket.write(data as Buffer);
          }
        });
      });
    };

    // TCP server error
    server.once('error', (err) => {
      close();
      reject(new Error(`TCP server error: ${err.message}`));
    });

    const getConnectionState = (): TunnelConnectionState => {
      return connectionState;
    };

    const onConnectionStateChange = (callback: TunnelConnectionStateCallback): (() => void) => {
      stateChangeCallbacks.add(callback);
      return () => {
        stateChangeCallbacks.delete(callback);
      };
    };

    // Listening
    server.once('listening', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        close();
        return reject(new Error('Failed to obtain listening address'));
      }
      resolve({
        address,
        close,
        getConnectionState,
        onConnectionStateChange,
      });
    });

    // Helper to clean up current connection but keep server alive
    const cleanupConnection = () => {
      cleanup();
      updateConnectionState('disconnected');
      if (tcpSocket && !tcpSocket.destroyed) {
        tcpSocket.destroy();
        tcpSocket = undefined;
      }
      // Reset reconnection state for next connection
      reconnectAttempts = 0;
      intentionalDisconnect = false;
      sessionId = undefined;
      lastError = undefined;
      logger.debug('Connection cleaned up, ready for new TCP connection');
    };

    // On TCP connection (can happen multiple times)
    server.on('connection', (socket) => {
      // If there's already an active connection, reject the new one
      if (tcpSocket && !tcpSocket.destroyed) {
        logger.debug('Rejecting new TCP connection - already have an active connection');
        socket.destroy();
        return;
      }

      // Generate a new sessionId for this TCP connection.
      // This ID persists across WebSocket reconnects, allowing the server
      // to associate reconnecting clients with their existing ADB session.
      sessionId = crypto.randomUUID();
      logger.debug('TCP client connected', 'sessionId', sessionId);
      tcpSocket = socket;

      // TCP socket handlers
      tcpSocket.on('close', () => {
        logger.debug('TCP socket closed by client');
        cleanupConnection();
      });

      tcpSocket.on('error', (err: any) => {
        logger.error('TCP socket error:', err);
        cleanupConnection();
      });

      // Start WebSocket connection
      setupWebSocket();
    });

    // Start listening
    server.listen(port, hostname);
  });
}

/**
 * Multiplexed mode: Multiple TCP connections multiplexed over a single WebSocket
 *
 * Each TCP connection is assigned a unique 32-bit connection ID. All data sent
 * to the WebSocket is prefixed with a 4-byte big-endian header containing the
 * connection ID. The server responds with data prefixed with the same header.
 *
 * A close signal for a connection is indicated by sending a header-only packet
 * (4 bytes with no payload) for that connection ID.
 */
async function startMultiplexedTcpTunnel(
  remoteURL: string,
  token: string | TokenSource,
  hostname: string,
  port: number,
  options?: TcpTunnelOptions,
): Promise<Tunnel> {
  const logLevel = options?.logLevel ?? 'info';

  const logger = {
    debug: (...args: any[]) => {
      if (logLevel === 'debug') console.log('[Tunnel:Mux]', ...args);
    },
    info: (...args: any[]) => {
      if (logLevel === 'info' || logLevel === 'debug') console.log('[Tunnel:Mux]', ...args);
    },
    warn: (...args: any[]) => {
      if (logLevel === 'warn' || logLevel === 'info' || logLevel === 'debug')
        console.warn('[Tunnel:Mux]', ...args);
    },
    error: (...args: any[]) => {
      if (logLevel !== 'none') console.error('[Tunnel:Mux]', ...args);
    },
  };

  return new Promise((resolve, reject) => {
    const server = net.createServer();

    // Map of connection ID to TCP socket
    const connections: Map<number, net.Socket> = new Map();
    // Counter for generating unique connection IDs
    let nextConnId = 1;

    let ws: WebSocket | undefined;
    let pingInterval: NodeJS.Timeout | undefined;
    let intentionalDisconnect = false;
    // True once the initial connect has succeeded. Initial-connect failures
    // reject the outer promise (no reconnect); only post-establishment drops
    // reconnect, keeping the local listener open so long builds survive a blip.
    let established = false;
    let connectionState: TunnelConnectionState = 'connecting';

    const maxReconnectAttempts = options?.maxReconnectAttempts ?? 6;
    const reconnectDelay = options?.reconnectDelay ?? 1000;
    const maxReconnectDelay = options?.maxReconnectDelay ?? 30000;
    let reconnectAttempts = 0;
    let reconnectTimeout: NodeJS.Timeout | undefined;
    let lastError: string | undefined;

    const stateChangeCallbacks: Set<TunnelConnectionStateCallback> = new Set();

    const updateConnectionState = (newState: TunnelConnectionState): void => {
      if (connectionState !== newState) {
        connectionState = newState;
        logger.debug(`Connection state changed to: ${newState}`);
        stateChangeCallbacks.forEach((callback) => {
          try {
            callback(newState);
          } catch (err) {
            logger.error('Error in connection state callback:', err);
          }
        });
      }
    };

    const cleanupWebSocket = () => {
      if (pingInterval) {
        clearInterval(pingInterval);
        pingInterval = undefined;
      }
      if (ws) {
        ws.removeAllListeners();
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(1000, 'close');
        }
        ws = undefined;
      }
    };

    const closeAllConnections = () => {
      for (const [connId, socket] of connections) {
        logger.debug(`Closing TCP connection ${connId}`);
        if (!socket.destroyed) {
          socket.destroy();
        }
      }
      connections.clear();
    };

    const close = () => {
      intentionalDisconnect = true;
      if (reconnectTimeout) {
        clearTimeout(reconnectTimeout);
        reconnectTimeout = undefined;
      }
      cleanupWebSocket();
      closeAllConnections();
      updateConnectionState('disconnected');
      if (server.listening) {
        server.close();
      }
    };

    // Single reconnect scheduler. After the tunnel is established, each attempt
    // drives it once: from ws.on('close'), or from a token source that failed
    // before there was a ws. The `reconnectTimeout` guard is
    // belt-and-suspenders. Mirrors the singleton
    // tunnel's backoff, but tears down per-connection streams on each drop
    // since a multiplexed connId cannot be resumed across a WS reconnect.
    const scheduleReconnect = (): void => {
      if (intentionalDisconnect || reconnectTimeout) {
        return;
      }
      if (isNonRetryableError(lastError ?? '')) {
        logger.error(`Closing multiplexed tunnel (non-retryable error): ${lastError}`);
        close();
        return;
      }
      if (reconnectAttempts >= maxReconnectAttempts) {
        logger.error(`Max reconnection attempts (${maxReconnectAttempts}) reached. Closing tunnel.`);
        close();
        return;
      }
      const currentDelay = Math.min(reconnectDelay * Math.pow(2, reconnectAttempts), maxReconnectDelay);
      reconnectAttempts++;
      updateConnectionState('reconnecting');
      logger.debug(`Scheduling reconnection attempt ${reconnectAttempts} in ${currentDelay}ms...`);
      reconnectTimeout = setTimeout(() => {
        reconnectTimeout = undefined;
        // A failed attempt schedules the next one itself, so here we only
        // swallow the rejection.
        setupWebSocket().catch(() => {});
      }, currentDelay);
    };

    // Send close signal for a connection (header-only packet)
    const sendCloseSignal = (connId: number) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        const header = encodeConnectionHeader(connId);
        ws.send(header);
        logger.debug(`Sent close signal for connection ${connId}`);
      }
    };

    // The remote side closed the connection. A slow local reader may still have bytes to receive, so
    // the socket ends after them. Closing at once while the client still sends would reset the
    // connection and lose them, so the client gets a moment to close its side first.
    const endConnection = (connId: number) => {
      const socket = connections.get(connId);
      if (!socket || socket.writableEnded) return;
      socket.end(() => {
        const timer = setTimeout(() => socket.destroy(), CLOSE_WAIT_MS);
        socket.once('close', () => clearTimeout(timer));
      });
      logger.debug(`Ended connection ${connId}`);
    };

    const setupWebSocket = async (): Promise<void> => {
      cleanupWebSocket();
      updateConnectionState('connecting');

      let authorization: string;
      try {
        authorization = await bearer(token);
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        logger.error('Failed to get the instance token:', lastError);
        if (established) scheduleReconnect();
        throw err;
      }
      if (intentionalDisconnect) throw new Error('Tunnel closed');

      return new Promise((resolveWs, rejectWs) => {
        // Build URL with mode=multiplexed query parameter
        const url = new URL(remoteURL);
        url.searchParams.set('mode', 'multiplexed');

        logger.debug(`Connecting WebSocket to: ${url.toString()}`);

        const proxyAgent = nodeProxyTransport.getWebSocketAgent(url.toString());
        ws = new WebSocket(url.toString(), {
          headers: { Authorization: authorization },
          ...(proxyAgent ? { agent: proxyAgent } : {}),
          perMessageDeflate: false,
        });

        ws.on('error', (err: any) => {
          const errMessage = err.message || String(err);
          lastError = errMessage;
          logger.error('WebSocket error:', errMessage, err.code || '');
          rejectWs(err);
        });

        ws.on('close', (code: number, reason: Buffer) => {
          if (pingInterval) {
            clearInterval(pingInterval);
            pingInterval = undefined;
          }
          logger.debug(`WebSocket disconnected (code=${code}, reason=${reason.toString()})`);

          // Per-connection streams cannot survive a WS drop (their remote peers
          // are gone), so tear them down; bazel's own gRPC retries re-establish
          // channels once the WS is back.
          closeAllConnections();

          // Before establishment, the listening handler's catch rejects + closes
          // (no reconnect). After establishment, a non-intentional drop reconnects
          // (keeping the listener open) instead of killing the tunnel.
          if (!established || intentionalDisconnect) {
            updateConnectionState('disconnected');
            return;
          }
          scheduleReconnect();
        });

        ws.on('open', () => {
          const socket = ws as WebSocket;
          logger.debug('WebSocket connected');
          reconnectAttempts = 0;
          lastError = undefined;
          updateConnectionState('connected');

          pingInterval = setInterval(() => {
            if (socket.readyState === WebSocket.OPEN) {
              (socket as any).ping();
            }
          }, 30_000);

          // WS → TCP: Demultiplex incoming data
          socket.on('message', (data: any) => {
            const buffer = data as Buffer;
            logger.debug(`WS→TCP raw message: ${buffer.length} bytes`);
            if (buffer.length < 4) {
              logger.error('Received binary frame shorter than 4 bytes; dropping');
              return;
            }

            const connId = decodeConnectionHeader(buffer);
            const payload = buffer.subarray(4);

            // Close signal (header only, no payload)
            if (payload.length === 0) {
              logger.debug(`Received close signal for connection ${connId}`);
              endConnection(connId);
              return;
            }

            logger.debug(
              `WS→TCP [conn=${connId}] ${payload.length} bytes: ${payload
                .subarray(0, Math.min(200, payload.length))
                .toString('utf8')
                .replace(/[\x00-\x1f]/g, '.')}`,
            );

            // Data after a close signal answers bytes that crossed it on the way. Writing it to the
            // ending socket would fail and drop what the local reader still has to receive.
            const tcpSocket = connections.get(connId);
            if (tcpSocket?.writable) {
              tcpSocket.write(payload);
            } else {
              logger.debug(`Received data for unknown/closed connection ${connId}`);
            }
          });

          // WebSocket is now ready - resolve the promise
          resolveWs();
        });
      });
    };

    // TCP server error
    server.once('error', (err) => {
      close();
      reject(new Error(`TCP server error: ${err.message}`));
    });

    const getConnectionState = (): TunnelConnectionState => {
      return connectionState;
    };

    const onConnectionStateChange = (callback: TunnelConnectionStateCallback): (() => void) => {
      stateChangeCallbacks.add(callback);
      return () => {
        stateChangeCallbacks.delete(callback);
      };
    };

    // Listening
    server.once('listening', async () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        close();
        return reject(new Error('Failed to obtain listening address'));
      }

      logger.debug(`Multiplexed tunnel listening on ${address.address}:${address.port}`);

      // Start WebSocket connection and wait for it to be ready
      try {
        await setupWebSocket();
        established = true;
        logger.debug('WebSocket ready, tunnel fully initialized');
        resolve({
          address,
          close,
          getConnectionState,
          onConnectionStateChange,
        });
      } catch (err) {
        close();
        reject(new Error(`Failed to establish WebSocket connection: ${err}`));
      }
    });

    // On TCP connection - allow multiple connections in multiplexed mode
    server.on('connection', (socket) => {
      // Until the upstream WS is OPEN there is no channel to carry this
      // connection: either it hasn't connected yet (the listener is up before
      // setupWebSocket resolves) or it dropped mid-build and is reconnecting.
      // Accepting it and dropping its bytes builds TCP backpressure that
      // surfaces to bazel as an opaque ECONNRESET wall; refuse it cleanly so
      // bazel's gRPC retries instead and succeed once the WS is up. (A real
      // build connects after the endpoint is advertised, i.e. post-establish.)
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        socket.destroy();
        return;
      }
      // Assign a unique connection ID
      const connId = nextConnId++;
      // Wrap around at 32-bit max to stay within uint32 range
      if (nextConnId > 0xffffffff) {
        nextConnId = 1;
      }

      connections.set(connId, socket);
      logger.debug(
        `New TCP connection ${connId} from ${socket.remoteAddress}:${socket.remotePort}, WS state=${ws?.readyState}, total connections=${connections.size}`,
      );

      // TCP → WS: Forward data with connection ID header
      socket.on('data', (chunk: Buffer) => {
        // The remote side already closed this connection. It would open a new one for more data.
        if (socket.writableEnded) return;
        if (ws && ws.readyState === WebSocket.OPEN) {
          const header = encodeConnectionHeader(connId);
          const framed = Buffer.concat([header, chunk]);
          logger.debug(
            `TCP→WS [conn=${connId}] ${chunk.length} bytes: ${chunk
              .subarray(0, Math.min(200, chunk.length))
              .toString('utf8')
              .replace(/[\x00-\x1f]/g, '.')}`,
          );
          ws.send(framed, (err) => {
            if (err) {
              logger.error(`TCP→WS [conn=${connId}] send error: ${err.message}`);
            }
          });
        } else {
          // The WS dropped mid-stream: close this connection cleanly instead of
          // silently buffering bytes that can never be delivered (the remote gRPC
          // peer is gone), so bazel sees a retryable disconnect rather than stalled
          // backpressure that eventually resets with an opaque error.
          logger.debug(`TCP→WS [conn=${connId}] WS not open (state=${ws?.readyState}), closing connection`);
          socket.destroy();
        }
      });

      socket.on('close', () => {
        logger.debug(`TCP connection ${connId} closed by client`);
        sendCloseSignal(connId);
        connections.delete(connId);
      });

      socket.on('error', (err: any) => {
        logger.error(`TCP connection ${connId} error:`, err);
        sendCloseSignal(connId);
        connections.delete(connId);
      });
    });

    // Start listening
    server.listen(port, hostname);
  });
}

/** HTTP status of a refused WebSocket upgrade, as ws reports it in the error message. */
export function upgradeStatus(errMessage: string): number | undefined {
  const match = errMessage.match(/Unexpected server response: (\d+)/);
  return match?.[1] ? parseInt(match[1], 10) : undefined;
}

export const isNonRetryableError = (errMessage: string): boolean => {
  const status = upgradeStatus(errMessage);
  return status !== undefined && status >= 400 && status < 500;
};

export function assertPort(port: number, name: string, min: number, max: number): void {
  if (!Number.isInteger(port) || port < min || port > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
}

/**
 * Encode a 32-bit connection ID as a 4-byte big-endian header
 */
export function encodeConnectionHeader(connId: number): Buffer {
  const header = Buffer.alloc(4);
  header.writeUInt32BE(connId, 0);
  return header;
}

/**
 * Decode a 4-byte big-endian header into a 32-bit connection ID
 */
export function decodeConnectionHeader(header: Buffer): number {
  if (header.length < 4) {
    throw new Error('Header must be at least 4 bytes');
  }
  return header.readUInt32BE(0);
}
