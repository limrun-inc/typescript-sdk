import { directInstanceErrorReason } from './direct-instance-errors';
import { deriveAdbHttpURL } from './destination-tunnel-url';
import { nodeProxyTransport } from './proxy-transport';
import { bearer, type TokenSource } from '../token-source';

/** A CA certificate the device now trusts. */
export interface TrustedCaCertificate {
  /** File name in Android's system store: the subject hash plus a suffix. */
  filename: string;
  /** SHA-256 of the certificate's DER encoding, in hex. */
  sha256: string;
}

/**
 * Adds a PEM CA certificate to an Android instance's trust stores
 * through websocket-proxy, which answers on the instance's ADB URL.
 */
export async function addTrustedCaCertificate(
  adbUrl: string,
  token: string | TokenSource,
  pem: string,
): Promise<TrustedCaCertificate> {
  return postTrustedCaCertificate(deriveAdbHttpURL(adbUrl, 'trusted-cas').toString(), token, pem);
}

/**
 * Posts a PEM CA certificate to an instance's `trusted-cas` endpoint. Both
 * platforms serve one; limulator answers errors as JSON, websocket-proxy as text.
 */
export async function postTrustedCaCertificate<T>(
  url: string,
  token: string | TokenSource,
  pem: string,
): Promise<T> {
  const response = await nodeProxyTransport.fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-pem-file', Authorization: await bearer(token) },
    body: pem,
  });
  if (!response.ok) {
    const reason = directInstanceErrorReason(await response.text());
    throw new Error(
      `Adding the CA certificate failed (${response.status}): ${reason || response.statusText}`,
    );
  }
  return (await response.json()) as T;
}
