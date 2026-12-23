import Limrun, { type Proxy } from '@limrun/api';

import { whoAmI } from './backend';
import { parseTunnelSelectors } from './tunnel-process';

/** What the proxy username carries to give each instance its own provider session. */
export const instancePlaceholder = '{instance}';

/** The one domain entry of a proxy that takes all traffic. */
const allTraffic = '*';

/** What a macOS instance sends through a proxy that takes all traffic, and what it does not. */
export const allTrafficNote =
  'On macOS, Android and Chrome, every TCP connection the instance opens to a public address goes ' +
  'through the proxy and UDP other than DNS does not leave, so QUIC falls back to TCP. A Mac and an ' +
  'Android emulator still look up names from Limrun, and a Mac has no IPv6. If the proxy fails, ' +
  'connections fail: nothing leaves directly.';

/** Checks a proxy name the way the API does: a lowercase DNS label. */
export function checkProxyName(value: string): string {
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(value) || value.length > 63) {
    throw new Error(
      'The proxy name takes lowercase letters, digits and dashes, at most 63 characters, starting and ending with a letter or digit.',
    );
  }
  return value;
}

/** Checks a proxy URL the way the API does on save. */
export function checkProxyUrl(value: string): string {
  let url: URL | undefined;
  try {
    url = new URL(value);
  } catch {
    // Reported below with the same message as a wrong scheme.
  }
  if (url?.protocol !== 'https:') {
    throw new Error(
      '--url must be an https address such as https://gate.example.com:7000. Plain http and SOCKS5 are not supported.',
    );
  }
  // Credentials in the URL would be stored and listed with the address.
  if (url.username || url.password) {
    throw new Error(
      '--url must not carry a username or password. Pass the username with --username or ' +
        '--username-secret, and name the secret that holds the password with --password-secret.',
    );
  }
  return value;
}

export function checkProxyUsername(value: string): string {
  if (!/^[!-9;-~]+$/.test(value)) {
    throw new Error('--username must be the proxy username, without spaces or colons.');
  }
  return value;
}

/** The secrets a proxy uses belong to the host they were saved for. */
export function sameProxyHost(a: string, b: string): boolean {
  return new URL(a).hostname === new URL(b).hostname;
}

/**
 * The domains a proxy is saved with: the single entry `*` for all traffic, or names and `*.`
 * wildcards. A proxy cannot reach a host:port route in a private network.
 */
export function parseProxyDomains(values: readonly string[] | undefined, all: boolean): string[] {
  if (all) {
    if (values?.length) throw new Error('--all-traffic cannot be combined with --domain.');
    return [allTraffic];
  }
  if (values?.some((value) => value.trim() === allTraffic)) {
    throw new Error('--domain takes names and *. wildcards. To send all traffic, pass --all-traffic.');
  }
  const domains = [...parseTunnelSelectors(values ?? [])];
  const route = domains.find((domain) => domain.includes(':'));
  if (route) {
    throw new Error(`A proxy takes domains only: ${route} is a host:port route.`);
  }
  return domains;
}

export function takesAllTraffic(domains: readonly string[]): boolean {
  return domains.length === 1 && domains[0] === allTraffic;
}

/** What a proxy carries, for people: its domains, or that it takes everything. */
export function proxyTraffic(domains: readonly string[], separator = ' '): string {
  return takesAllTraffic(domains) ? 'all traffic' : domains.join(separator);
}

/** A proxy's address without the scheme, which is always https. */
export function proxyAddress(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** The username as far as the caller may see it. A secret's value is never shown. */
export function proxyUsername(proxy: Pick<Proxy, 'username' | 'usernameSecret'>): string {
  if (proxy.usernameSecret) return 'kept in a secret';
  return proxy.username ?? '';
}

/** The proxy an instance recorded at create, as one line of `get` output. */
export function instanceProxyLine(proxy: { name: string; domains: string[] }): string {
  return `Proxy: ${proxy.name} (${proxyTraffic(proxy.domains, ', ')})`;
}

/** The managed proxy of an instance that sends all its traffic through it, as one line of `get` output. */
export function managedProxyLine(country?: string): string {
  return `Proxy: managed, run by Limrun (all traffic)${country ? `, exits in ${country}` : ''}`;
}

/** Finds an organization's proxy by the name instances use. */
export async function findProxy(client: Limrun, organizationId: string, name: string): Promise<Proxy> {
  const { proxies } = await client.proxies.list({ organizationId });
  const proxy = proxies.find((candidate) => candidate.name === name);
  if (!proxy) throw new Error(`Proxy ${name} does not exist.`);
  return proxy;
}

/** What a create names in spec.proxy to ask for the residential proxy Limrun runs. */
export const residentialProxy = 'limrun/residential';

/** What `--proxy` takes for the proxy Limrun runs. */
export const managedProxy = 'managed';

/** The names of the organization's saved proxies. */
export async function savedProxyNames(client: Limrun): Promise<string[]> {
  const { proxies } = await client.proxies.list({ organizationId: await whoAmI(client) });
  return proxies.map((proxy) => proxy.name);
}

/**
 * What a create sends as `spec.proxy` for `--proxy` and `--residential-proxy`.
 *
 * `--proxy managed` asks for the proxy Limrun runs. An organization may have saved a proxy of its
 * own under that name before the word meant anything. Then `--proxy managed` stays that proxy, so
 * no command changes where its traffic leaves, and `note` tells the caller how to ask for Limrun's.
 * The saved names are read only for that one value; a failure to read them is the caller's error,
 * because guessing either way could send traffic through the wrong proxy.
 */
export async function requestedProxy(
  flags: {
    proxy?: string | undefined;
    'residential-proxy'?: boolean | undefined;
    'proxy-country'?: string | undefined;
  },
  saved: () => Promise<string[]>,
): Promise<{ proxy?: string; country?: string; note?: string }> {
  const requested = await withoutCountry(flags, saved);
  const country = flags['proxy-country']?.toUpperCase();
  if (country === undefined) return requested;
  // A country on a saved proxy or on a direct instance would be accepted and do nothing.
  if (requested.proxy !== residentialProxy) {
    throw new Error(
      requested.proxy === managedProxy ?
        '--proxy-country applies to the proxy Limrun runs, and --proxy managed is your saved proxy of that name. Pass --residential-proxy with it.'
      : '--proxy-country applies to --proxy managed only.',
    );
  }
  if (!/^[A-Z]{2}$/.test(country)) {
    throw new Error('--proxy-country takes a two-letter country code, such as DE.');
  }
  return { proxy: `${residentialProxy}/${country}`, country };
}

async function withoutCountry(
  flags: { proxy?: string | undefined; 'residential-proxy'?: boolean | undefined },
  saved: () => Promise<string[]>,
): Promise<{ proxy?: string; note?: string }> {
  if (flags['residential-proxy'] || flags.proxy === residentialProxy) return { proxy: residentialProxy };
  if (flags.proxy === undefined) return {};
  if (flags.proxy !== managedProxy) return { proxy: flags.proxy };
  if (!(await saved()).includes(managedProxy)) return { proxy: residentialProxy };
  return {
    proxy: managedProxy,
    note:
      'Using your saved proxy named managed, not the one Limrun runs. ' +
      'For the proxy Limrun runs, pass --residential-proxy, or rename your proxy.',
  };
}

/** The flags every create that takes a proxy shares. Each command adds its own --proxy help. */
export const managedProxyFlagHelp = {
  residential:
    'The residential proxy that Limrun runs, as --proxy managed. Use it when you have saved a ' +
    'proxy of your own under the name managed.',
  country:
    'With --proxy managed, the country the proxy exits in, as a two-letter code such as DE. ' +
    'Without it Limrun picks the country closest to the hardware the instance runs on, and get ' +
    'shows which. A country that is not offered there is refused, never replaced by another. ' +
    'It does not apply to a proxy of your own.',
};

/** What a macOS instance on that proxy sends through it, and what it does not. */
export const residentialProxyNote =
  'Every TCP connection the Mac opens to a public IPv4 address goes through a residential proxy that ' +
  'Limrun runs. UDP other than DNS is dropped, DNS lookups still leave from Limrun, and the Mac has no ' +
  'IPv6. If the proxy fails, connections fail: nothing leaves directly.';

/**
 * Why an instance that create returned is not on the proxy the caller asked for, or on one when
 * the caller asked for none; undefined when it is as asked. `wanted` is a proxy's name, or
 * `residentialProxy`. The API reuses only an instance on the same proxy with the same domains, so
 * this fails loudly should a returned instance ever differ: its traffic would leave somewhere the
 * caller did not choose.
 */
export function proxyMismatch(
  platform: 'android' | 'ios' | 'macos' | 'chrome' | 'windows',
  instance: {
    metadata: { id: string };
    spec?: { proxy?: { name: string }; residentialProxy?: boolean; proxyCountry?: string };
  },
  requested: string | undefined,
  country?: string,
): string | undefined {
  // The request names the managed proxy with or without a country; the instance reports the two apart.
  const wanted = requested?.startsWith(`${residentialProxy}/`) ? residentialProxy : requested;
  const recorded = instance.spec?.residentialProxy ? residentialProxy : instance.spec?.proxy?.name;
  if (recorded === wanted) {
    // An instance placed already reports where it exits. Anywhere but the country asked for is
    // an error, never a quiet substitute.
    const exits = instance.spec?.proxyCountry;
    if (!country || !exits || exits === country) return undefined;
    return (
      `Instance ${instance.metadata.id} exits in ${exits}, not ${country}.\n` +
      `Delete it with: lim ${platform} delete ${instance.metadata.id}`
    );
  }
  const named = (proxy: string) => (proxy === residentialProxy ? 'the managed proxy' : `proxy ${proxy}`);
  const id = instance.metadata.id;
  return (
    `Instance ${id} uses ${recorded ? named(recorded) : 'no proxy'}, ` +
    `${wanted ? `not ${wanted === residentialProxy ? named(wanted) : wanted}` : 'and none was asked for'}. ` +
    'An instance keeps the proxy it was created with.\n' +
    `Delete it with: lim ${platform} delete ${id}`
  );
}
