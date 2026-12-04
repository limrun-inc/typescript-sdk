import { VERSION } from '../version';

export function sdkUserAgent(prefix?: string): string {
  const sdk = `Limrun/JS ${VERSION}`;
  const trimmed = prefix?.trim();
  return trimmed ? `${trimmed} ${sdk}` : sdk;
}
