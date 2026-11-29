// Browser build of proxy-transport.ts. Browsers apply their own proxy settings to fetch and
// WebSocket, so requests go straight to the global fetch; raw TCP connections are Node-only.
import type { Fetch } from './builtin-types';
import { nodeOnlyFunction } from './node-only';

export type { TcpConnectOptions, TcpConnectResult } from './proxy-transport';

const globalFetch: Fetch = (input, init) => fetch(input, init);

export const nodeProxyTransport = {
  fetch: globalFetch,
  fetchLongRequest: globalFetch,
  getWebSocketAgent(_url: string): undefined {
    return undefined;
  },
  connectTcp: nodeOnlyFunction('Opening a TCP connection'),
};
