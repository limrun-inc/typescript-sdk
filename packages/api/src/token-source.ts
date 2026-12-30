/**
 * Returns the current instance token. The SDK calls it for every connection, reconnect and request,
 * so return a token you already hold while it is valid. An error, or no token within 30 seconds,
 * counts as a failed attempt: a reconnect tries again after its delay.
 */
export type TokenSource = () => string | Promise<string>;

const SOURCE_TIMEOUT_MS = 30_000;

/**
 * The token to use now. A source's failure becomes a plain Error, because an event stream takes an
 * AbortError for its own close and stops reconnecting.
 */
export async function currentToken(token: string | TokenSource): Promise<string> {
  if (typeof token !== 'function') return token;
  let timer: NodeJS.Timeout | undefined;
  // A source that never answers would otherwise hold a reconnect forever.
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`no answer within ${SOURCE_TIMEOUT_MS / 1000} seconds`)),
      SOURCE_TIMEOUT_MS,
    );
  });
  try {
    const current = await Promise.race([token(), deadline]);
    // A stray line break would otherwise make opening the WebSocket throw instead of fail, and
    // undefined would reach the instance as text, whose refusal is final.
    if (typeof current !== 'string' || !/^[\x21-\x7e]+$/.test(current)) {
      throw new Error('the token source returned an empty or malformed token');
    }
    return current;
  } catch (err) {
    // @ts-ignore - not all envs have native support for cause yet
    throw new Error(`Failed to get the instance token: ${err instanceof Error ? err.message : err}`, {
      cause: err,
    });
  } finally {
    clearTimeout(timer);
  }
}

/** The Authorization header value to use now. */
export async function bearer(token: string | TokenSource): Promise<string> {
  return `Bearer ${await currentToken(token)}`;
}
