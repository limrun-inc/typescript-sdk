import forge from 'node-forge';
import { sameUDID } from './internal/udid';

export type ProvisioningProfileInfo = {
  name?: string;
  uuid?: string;
  teamID?: string;
  applicationIdentifier?: string;
  bundleID?: string;
  provisionedDevices: string[];
  /**
   * Serial numbers (uppercase hex, no leading zeros) of the developer
   * certificates embedded in the profile; the profile is only usable for
   * signing with one of these certificates.
   */
  certificateSerialNumbers: string[];
  getTaskAllow?: boolean;
  expirationDate?: string;
};

export function profileContainsDevice(profile: ProvisioningProfileInfo, deviceUDID?: string) {
  return profile.provisionedDevices.some((device) => sameUDID(device, deviceUDID));
}

/** Matches exact bundle IDs plus Apple's `*` and `com.example.*` wildcards. */
export function profileMatchesBundleID(profile: ProvisioningProfileInfo, bundleID?: string) {
  const expected = (bundleID ?? '').trim();
  const profileBundleID = (profile.bundleID ?? '').trim();
  if (!expected || !profileBundleID) return false;
  if (profileBundleID === expected) return true;
  if (profileBundleID === '*') return true;
  if (!profileBundleID.endsWith('.*')) return false;
  return expected.startsWith(profileBundleID.slice(0, -1));
}

export async function parseProvisioningProfile(file: File) {
  return parseProvisioningProfileBytes(new Uint8Array(await file.arrayBuffer()));
}

export function parseProvisioningProfileBase64(base64: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return parseProvisioningProfileBytes(bytes);
}

export function parseProvisioningProfileBytes(bytes: Uint8Array) {
  const text = new TextDecoder('latin1').decode(bytes);
  const start = text.indexOf('<?xml');
  const end = text.indexOf('</plist>');
  if (start < 0 || end < start) {
    throw new Error('Provisioning profile plist not found.');
  }
  const xml = text.slice(start, end + '</plist>'.length);
  // Defensively reject entity declarations before parsing: they are the vector
  // for XML entity-expansion (billion-laughs) attacks and never appear in a
  // real provisioning profile. The standard Apple `<!DOCTYPE plist PUBLIC ...>`
  // (an external DTD reference with no internal entity subset) is benign —
  // the parser below skips it without fetching anything — so it is allowed.
  if (/<!ENTITY/i.test(xml)) {
    throw new Error('Provisioning profile plist contains a disallowed ENTITY declaration.');
  }
  let root: PlistElement;
  try {
    root = parsePlistXml(xml);
  } catch {
    throw new Error('Provisioning profile plist could not be parsed.');
  }
  const dict = root.children
    .find((element) => element.tagName === 'plist')
    ?.children.find((element) => element.tagName === 'dict');
  if (!dict) {
    throw new Error('Provisioning profile plist dictionary not found.');
  }
  const value = readPlistValue(dict);
  if (!isRecord(value)) {
    throw new Error('Provisioning profile plist has an unexpected shape.');
  }
  const entitlements = isRecord(value.Entitlements) ? value.Entitlements : {};
  const applicationIdentifier = stringValue(entitlements['application-identifier']);
  const bundleID = bundleIDFromApplicationIdentifier(applicationIdentifier);
  return {
    name: stringValue(value.Name),
    uuid: stringValue(value.UUID),
    teamID:
      stringValue(entitlements['com.apple.developer.team-identifier']) ??
      stringArrayValue(value.TeamIdentifier)[0],
    applicationIdentifier,
    bundleID,
    provisionedDevices: stringArrayValue(value.ProvisionedDevices),
    certificateSerialNumbers: certificateSerialNumbers(stringArrayValue(value.DeveloperCertificates)),
    getTaskAllow: booleanValue(entitlements['get-task-allow']),
    expirationDate: stringValue(value.ExpirationDate),
  } satisfies ProvisioningProfileInfo;
}

/**
 * Normalizes a certificate serial number for comparison: uppercase hex
 * without leading zeros, the format Apple's portal reports in serialNum.
 */
export function normalizeCertificateSerial(serial?: string) {
  const normalized = (serial ?? '').replace(/^0+/, '').toUpperCase();
  return normalized || undefined;
}

/**
 * Reads the serial numbers of the DER certificates embedded in a profile's
 * DeveloperCertificates array. Unparseable entries are skipped: a profile
 * with an exotic certificate should degrade to weaker filtering, not fail
 * the whole parse.
 */
function certificateSerialNumbers(developerCertificatesBase64: string[]) {
  const serials: string[] = [];
  for (const entry of developerCertificatesBase64) {
    try {
      // Plist <data> payloads wrap base64 across lines; atob rejects whitespace.
      const der = atob(entry.replace(/\s+/g, ''));
      const certificate = forge.pki.certificateFromAsn1(forge.asn1.fromDer(forge.util.createBuffer(der)));
      const serial = normalizeCertificateSerial(certificate.serialNumber);
      if (serial && !serials.includes(serial)) serials.push(serial);
    } catch {
      // Skip certificates forge cannot parse.
    }
  }
  return serials;
}

function bundleIDFromApplicationIdentifier(applicationIdentifier?: string) {
  if (!applicationIdentifier) return undefined;
  const dot = applicationIdentifier.indexOf('.');
  return dot >= 0 ? applicationIdentifier.slice(dot + 1) : undefined;
}

/** An XML element with the concatenated text of everything inside it, like DOM textContent. */
type PlistElement = { tagName: string; children: PlistElement[]; text: string };

const XML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeXmlText(text: string) {
  return text.replace(/&([^;]*);/g, (_, entity: string) => {
    if (entity in XML_ENTITIES) return XML_ENTITIES[entity]!;
    const code =
      /^#x[0-9a-f]+$/i.test(entity) ? parseInt(entity.slice(2), 16)
      : /^#[0-9]+$/.test(entity) ? parseInt(entity.slice(1), 10)
      : NaN;
    if (!Number.isFinite(code) || code > 0x10ffff) throw new Error(`Unknown XML entity &${entity};`);
    return String.fromCodePoint(code);
  });
}

/**
 * Reads the small XML subset a plist uses into an element tree. Works in browsers and Node,
 * which has no DOMParser. Throws on mismatched or unterminated markup.
 */
function parsePlistXml(xml: string): PlistElement {
  const root: PlistElement = { tagName: '#document', children: [], text: '' };
  const open = [root];
  const appendText = (text: string) => {
    for (const element of open) element.text += text;
  };
  const indexAfter = (marker: string, from: number) => {
    const index = xml.indexOf(marker, from);
    if (index < 0) throw new Error(`Unterminated XML markup; expected ${marker}.`);
    return index + marker.length;
  };
  let position = 0;
  while (position < xml.length) {
    const tagStart = xml.indexOf('<', position);
    if (tagStart < 0) {
      appendText(decodeXmlText(xml.slice(position)));
      break;
    }
    if (tagStart > position) appendText(decodeXmlText(xml.slice(position, tagStart)));
    if (xml.startsWith('<!--', tagStart)) {
      position = indexAfter('-->', tagStart + 4);
    } else if (xml.startsWith('<![CDATA[', tagStart)) {
      const end = indexAfter(']]>', tagStart);
      appendText(xml.slice(tagStart + '<![CDATA['.length, end - 3));
      position = end;
    } else if (xml.startsWith('<?', tagStart)) {
      position = indexAfter('?>', tagStart);
    } else if (xml.startsWith('<!', tagStart)) {
      position = indexAfter('>', tagStart);
    } else {
      const tagEnd = indexAfter('>', tagStart);
      const tag = xml.slice(tagStart + 1, tagEnd - 1);
      if (tag.startsWith('/')) {
        const element = open.pop();
        if (open.length === 0 || element?.tagName !== tag.slice(1).trim())
          throw new Error(`Unexpected closing tag <${tag}>.`);
      } else {
        const selfClosing = tag.endsWith('/');
        const tagName = (selfClosing ? tag.slice(0, -1) : tag).trim().split(/\s/, 1)[0] ?? '';
        if (!/^[A-Za-z_][\w.:-]*$/.test(tagName)) throw new Error(`Invalid tag <${tag}>.`);
        const element: PlistElement = { tagName, children: [], text: '' };
        open[open.length - 1]!.children.push(element);
        if (!selfClosing) open.push(element);
      }
      position = tagEnd;
    }
  }
  if (open.length !== 1) throw new Error(`Unclosed tag <${open[open.length - 1]!.tagName}>.`);
  return root;
}

function readPlistValue(element: PlistElement): unknown {
  switch (element.tagName) {
    case 'dict':
      return readPlistDict(element);
    case 'array':
      return element.children.map(readPlistValue);
    case 'true':
      return true;
    case 'false':
      return false;
    default:
      return element.text;
  }
}

function readPlistDict(dict: PlistElement) {
  const result: Record<string, unknown> = {};
  const children = dict.children;
  for (let index = 0; index < children.length; index += 2) {
    const key = children[index];
    const value = children[index + 1];
    if (!key || key.tagName !== 'key' || !value) continue;
    result[key.text] = readPlistValue(value);
  }
  return result;
}

function stringValue(value: unknown) {
  return typeof value === 'string' && value ? value : undefined;
}

function stringArrayValue(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function booleanValue(value: unknown) {
  return typeof value === 'boolean' ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
