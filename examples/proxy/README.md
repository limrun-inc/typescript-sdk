# Send instance traffic through your own proxy

These examples create a macOS instance that names a proxy you saved earlier in `spec.proxy`,
print the proxy the instance recorded, and delete the instance. They create no proxies and no
secrets.

- `selected-domains.ts` uses a proxy saved with a list of domains. The instance sends those
  domains through the proxy and everything else as usual. Android instances take such a proxy
  the same way. An iOS instance cannot use a proxy of your own yet; it takes
  `spec.residentialProxy` instead.
- `all-traffic.ts` uses a proxy saved for all traffic, which only macOS instances can name.

Save the proxy first, in the console (Network) or with the CLI. The password stays in a secret:

```sh
lim secret create provider/password
printf %s "$PROXY_PASSWORD" | lim secret write provider/password --stdin

lim proxy create residential --url https://gate.example.com:7000 \
  --username 'acct-session-{instance}' --password-secret provider/password \
  --domain example.com --domain '*.example.org'

lim proxy create everything --url https://gate.example.com:7000 \
  --username acct --password-secret provider/password --all-traffic
```

Set `LIM_API_KEY`, install dependencies, and run with the proxy's name:

```sh
yarn selected-domains residential
yarn all-traffic everything
```

## What all traffic covers

- macOS instances only.
- Every TCP connection the Mac opens to a public address goes through the proxy.
- UDP other than DNS is dropped, so browsers fall back from QUIC to TCP.
- DNS lookups still leave from Limrun, not through the proxy.
- The Mac has no IPv6.
- If the proxy fails, connections fail. Nothing leaves directly.
