/**
 * The WebSocket a Chrome DevTools Protocol client connects to, from an instance's status.apiUrl.
 * It takes the instance's token as a Bearer Authorization header.
 */
export function chromeCdpUrl(apiUrl: string | undefined): string | undefined {
  if (!apiUrl) return undefined;
  return `${apiUrl.replace(/^http/, 'ws').replace(/\/+$/, '')}/cdp`;
}
