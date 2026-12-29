/**
 * Returns the current instance token. The SDK calls it for every connection, reconnect and request,
 * so return a token you already hold while it is valid. An error counts as a failed attempt: a
 * reconnect tries again after its delay.
 */
export type TokenSource = () => string | Promise<string>;

/** The token to use now. */
export async function currentToken(token: string | TokenSource): Promise<string> {
  return typeof token === 'function' ? token() : token;
}

/** The Authorization header value to use now. */
export async function bearer(token: string | TokenSource): Promise<string> {
  return `Bearer ${await currentToken(token)}`;
}
