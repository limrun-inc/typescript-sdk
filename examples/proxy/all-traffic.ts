import { Limrun } from '@limrun/api';

// Creates a macOS instance that sends all its traffic through an existing proxy. Only macOS
// instances can name such a proxy. Save it first, for example:
//
//   lim proxy create everything --url https://gate.example.com:7000 \
//     --username acct --password-secret provider/password --all-traffic
//
// What to expect inside the Mac:
// - Every TCP connection it opens to a public address goes through the proxy.
// - UDP other than DNS is dropped, so browsers fall back from QUIC to TCP.
// - DNS lookups still leave from Limrun, not through the proxy.
// - There is no IPv6.
// - If the proxy fails, connections fail. Nothing leaves directly.

const apiKey = process.env['LIM_API_KEY'];
const proxy = process.argv[2] ?? process.env['LIM_PROXY'];

if (!apiKey || !proxy) {
  console.error('Usage: LIM_API_KEY=... npm run all-traffic -- <proxy name>   (or set LIM_PROXY)');
  process.exit(1);
}

const limrun = new Limrun({ apiKey });

// Wait returns only once the instance is ready. A proxy cannot be combined with spec.tunnel.
const instance = await limrun.macosInstances.create({ wait: true, spec: { proxy } });
try {
  console.log(`Instance ${instance.metadata.id} created`);
  const recorded = instance.spec.proxy;
  if (!recorded) throw new Error('The instance did not record a proxy.');
  // A proxy that takes all traffic has the single domain "*".
  const all = recorded.domains.length === 1 && recorded.domains[0] === '*';
  console.log(
    `Proxy ${recorded.name} (${recorded.id}) carries: ${all ? 'all traffic' : recorded.domains.join(', ')}`,
  );
  if (!all) console.warn(`${recorded.name} carries chosen domains only. Save one with --all-traffic.`);
} finally {
  await limrun.macosInstances.delete(instance.metadata.id);
  console.log('Deleted instance');
}
