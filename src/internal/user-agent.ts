import { VERSION } from '../version';

export function sdkUserAgent(prefix?: string, name = 'Limrun'): string {
  const sdk = `${name}/JS ${VERSION}`;
  const trimmed = prefix?.trim();
  return trimmed ? `${trimmed} ${sdk}` : sdk;
}
