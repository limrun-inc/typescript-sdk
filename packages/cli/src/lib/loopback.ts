import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { digest } from '@limrun/device-keys';

export async function loopback() {
  const verifier = randomBytes(32).toString('base64url');
  const state = randomBytes(32).toString('base64url');
  const challenge = await digest(verifier);
  let receive!: (code: string) => void;
  const pending = new Promise<string>((resolve) => {
    receive = resolve;
  });
  let host = '';
  const server = createServer((req, res) => {
    if (!req.url?.startsWith('/callback?')) {
      res.writeHead(400).end();
      return;
    }
    const url = new URL(req.url, 'http://127.0.0.1');
    const code = url.searchParams.get('code');
    if (
      req.method !== 'GET' ||
      req.headers.host !== host ||
      url.pathname !== '/callback' ||
      url.searchParams.get('state') !== state ||
      !code
    ) {
      res.writeHead(400).end();
      return;
    }
    res
      .writeHead(200, {
        'Content-Type': 'text/plain',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
      })
      .end('Return to your terminal to finish signing in. You can close this tab.');
    receive(code);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('No loopback address.');
  }
  host = '127.0.0.1:' + address.port;
  const redirect_uri = 'http://' + host + '/callback';
  return {
    request: { redirect_uri, state, code_challenge: challenge, code_challenge_method: 'S256' },
    async wait(deadline: number) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('Login expired. Run lim login again.')),
            Math.max(1, deadline - Date.now()),
          );
        });
        const code = await Promise.race([pending, timeout]);
        return { grant_type: 'authorization_code', code, redirect_uri, code_verifier: verifier };
      } finally {
        clearTimeout(timer);
      }
    },
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
