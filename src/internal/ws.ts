// The WebSocket client the SDK uses. Browser bundles swap this file for ws.browser.ts, which wraps
// the browser's own WebSocket in the subset of the `ws` API the SDK calls.
export { WebSocket, WebSocketServer, type Data, type RawData } from 'ws';
