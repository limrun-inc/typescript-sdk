import crypto from 'crypto';

/** The base32 alphabet of TypeID suffixes. */
const TYPEID_ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';

/** UUIDv5 namespace for IDs that are not TypeIDs: the RFC 4122 URL namespace. */
const URL_NAMESPACE = '6ba7b811-9dad-11d1-80b4-00c04fd430c8';

/**
 * The simulator UDID that `lim ios simctl --compat` and `lim ios xctest --udid` give an iOS
 * instance, in the uppercase 8-4-4-4-12 form CoreSimulator uses.
 *
 * Instance IDs are TypeIDs, `ios_<region>_<suffix>`, whose 26-character suffix encodes a UUID,
 * so the UDID is that UUID. An ID of any other shape gets a name-based UUIDv5 over the
 * `limrun:<id>` name in the URL namespace instead. Either way the same ID always maps to the same
 * UDID, and finding the instance of a UDID means listing instances and comparing.
 */
export function instanceUdid(instanceId: string): string {
  const suffix = instanceId.slice(instanceId.lastIndexOf('_') + 1);
  const bytes = decodeTypeIdSuffix(suffix) ?? uuidV5(URL_NAMESPACE, `limrun:${instanceId}`);
  return formatUuid(bytes);
}

/** The 16 bytes a TypeID suffix encodes, or undefined when the text is not a TypeID suffix. */
export function decodeTypeIdSuffix(suffix: string): Buffer | undefined {
  // 26 characters carry 130 bits; a valid suffix leaves the top two at zero, so it starts with 0-7.
  if (!/^[0-7][0-9a-hjkmnp-tv-z]{25}$/.test(suffix)) return undefined;
  let value = 0n;
  for (const char of suffix) {
    value = (value << 5n) | BigInt(TYPEID_ALPHABET.indexOf(char));
  }
  return Buffer.from(value.toString(16).padStart(32, '0'), 'hex');
}

function uuidV5(namespace: string, name: string): Buffer {
  const hash = crypto
    .createHash('sha1')
    .update(Buffer.from(namespace.replace(/-/g, ''), 'hex'))
    .update(name, 'utf8')
    .digest()
    .subarray(0, 16);
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  return hash;
}

function formatUuid(bytes: Buffer): string {
  const hex = bytes.toString('hex').toUpperCase();
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** True when the text has the shape of a simulator UDID. */
export function looksLikeUdid(text: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text);
}

/** The item whose instance has this UDID or, as a convenience, this instance ID. */
export function findByUdid<T extends { metadata: { id: string } }>(
  items: T[],
  udidOrId: string,
): T | undefined {
  const wanted = udidOrId.toUpperCase();
  return items.find((item) => item.metadata.id === udidOrId || instanceUdid(item.metadata.id) === wanted);
}
