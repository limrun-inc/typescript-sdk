// Browser build of ws.ts: the browser's WebSocket behind the part of the `ws` API the SDK uses.
// Connection options such as a proxy agent have no browser equivalent and are ignored; the browser
// answers server pings on its own, so ping() does nothing.
import { Buffer } from 'buffer';
import { LimrunError } from '../core/error';
import { nodeOnlyClass } from './node-only';

export type Data = string | Buffer | ArrayBuffer | Buffer[];
export type RawData = Buffer | ArrayBuffer | Buffer[];

/** Serving WebSockets needs a Node HTTP server. */
export const WebSocketServer = nodeOnlyClass('WebSocketServer');

type Listener = (...args: any[]) => void;

export class WebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readonly CONNECTING = 0;
  readonly OPEN = 1;
  readonly CLOSING = 2;
  readonly CLOSED = 3;

  private readonly socket: globalThis.WebSocket;
  private readonly listeners = new Map<string, Listener[]>();

  constructor(address: string | URL, _protocolsOrOptions?: unknown, _options?: unknown) {
    const NativeWebSocket = (globalThis as any).WebSocket as typeof globalThis.WebSocket | undefined;
    if (!NativeWebSocket) {
      throw new LimrunError(
        '`WebSocket` is not defined as a global; this runtime cannot open instance connections.',
      );
    }
    this.socket = new NativeWebSocket(String(address));
    this.socket.binaryType = 'arraybuffer';
    this.socket.onopen = () => this.emit('open');
    this.socket.onmessage = (event) => {
      const isBinary = typeof event.data !== 'string';
      this.emit('message', isBinary ? Buffer.from(event.data as ArrayBuffer) : event.data, isBinary);
    };
    this.socket.onerror = () => this.emit('error', new Error('WebSocket connection error'));
    this.socket.onclose = (event) => this.emit('close', event.code, Buffer.from(event.reason ?? ''));
  }

  get readyState(): number {
    return this.socket.readyState;
  }

  get url(): string {
    return this.socket.url;
  }

  on(event: string, listener: Listener): this {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
    return this;
  }

  addListener(event: string, listener: Listener): this {
    return this.on(event, listener);
  }

  once(event: string, listener: Listener): this {
    const wrapped: Listener = (...args) => {
      this.off(event, wrapped);
      listener(...args);
    };
    return this.on(event, wrapped);
  }

  off(event: string, listener: Listener): this {
    const list = this.listeners.get(event);
    if (list) {
      this.listeners.set(
        event,
        list.filter((l) => l !== listener),
      );
    }
    return this;
  }

  removeListener(event: string, listener: Listener): this {
    return this.off(event, listener);
  }

  removeAllListeners(event?: string): this {
    if (event === undefined) this.listeners.clear();
    else this.listeners.delete(event);
    return this;
  }

  send(data: unknown, optionsOrCallback?: unknown, callback?: (err?: Error) => void): void {
    const cb =
      typeof optionsOrCallback === 'function' ? (optionsOrCallback as (err?: Error) => void) : callback;
    try {
      this.socket.send(data as any);
    } catch (err) {
      if (cb) queueMicrotask(() => cb(err as Error));
      else throw err;
      return;
    }
    if (cb) queueMicrotask(() => cb());
  }

  ping(): void {}

  close(code?: number, reason?: string | Buffer): void {
    this.socket.close(code, reason === undefined ? undefined : String(reason));
  }

  terminate(): void {
    this.socket.close();
  }

  private emit(event: string, ...args: unknown[]): void {
    for (const listener of [...(this.listeners.get(event) ?? [])]) listener(...args);
  }
}
