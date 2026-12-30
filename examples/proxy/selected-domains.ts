import { Limrun } from '@limrun/api';

// Creates a macOS instance that sends the domains of an existing proxy through it, and everything
// else as usual. Save the proxy first, for example:
//
//   lim proxy create residential --url https://gate.example.com:7000 \
//     --username 'acct-session-{instance}' --password-secret provider/password \
//     --domain example.com --domain '*.example.org'

const apiKey = process.env['LIM_API_KEY'];
const proxy = process.argv[2] ?? process.env['LIM_PROXY'];

if (!apiKey || !proxy) {
  console.error('Usage: LIM_API_KEY=... npm run selected-domains -- <proxy name>   (or set LIM_PROXY)');
  process.exit(1);
}

const limrun = new Limrun({ apiKey });

// Wait returns only once the instance is ready. A proxy cannot be combined with spec.tunnel.
const instance = await limrun.macosInstances.create({ wait: true, spec: { proxy } });
try {
  console.log(`Instance ${instance.metadata.id} created`);
  // What the instance recorded at create. Domains added to the proxy later reach new instances only.
  const recorded = instance.spec.proxy;
  if (!recorded) throw new Error('The instance did not record a proxy.');
  console.log(`Proxy ${recorded.name} (${recorded.id}) carries: ${recorded.domains.join(', ')}`);
  console.log('Connections to those domains leave from the proxy and fail if it cannot carry them.');
} finally {
  await limrun.macosInstances.delete(instance.metadata.id);
  console.log('Deleted instance');
}
