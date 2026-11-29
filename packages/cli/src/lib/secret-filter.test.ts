import type { SecretMetadata } from '@limrun/api/resources/secrets';
import { formatSecretMetadata, globMatcher, parseSecretFilter } from './secret-filter';

const secret = (name: string, type: string, metadata: Record<string, unknown> = {}): SecretMetadata => ({
  id: 'secret_x',
  name,
  type,
  metadata,
  organizationId: 'org',
  storageLocation: 'us',
  state: 'ready',
  createdAt: '2026-11-29T00:00:00Z',
});

const profile = secret('TEAM/1f2e', 'appleProvisioningProfile', {
  bundleIDs: ['com.example.app', 'com.example.app.widget'],
  teamID: 'TEAM',
  expirationDate: '2027-11-29',
});
const certificate = secret('TEAM/DISTRIBUTION', 'appleCertificate', { serialNumber: '1A2B', teamID: 'TEAM' });
const npm = secret('npm/token', 'generic', { registry: 'npm', retries: 3, nested: { a: 1 } });
const all = [profile, certificate, npm];
const names = (flags: Parameters<typeof parseSecretFilter>[0]) =>
  all.filter(parseSecretFilter(flags).matches).map((s) => s.name);

test('globs follow the secret permission syntax and match the whole value', () => {
  expect(globMatcher('TEAM/*')('TEAM/DISTRIBUTION')).toBe(true);
  expect(globMatcher('TEAM/*')('OTHER/TEAM/x')).toBe(false);
  expect(globMatcher('npm/toke?')('npm/token')).toBe(true);
  expect(globMatcher('a.b')('axb')).toBe(false);
  expect(globMatcher('exact')('exact-not')).toBe(false);
});

test('an exact name stays a server filter; anything else filters here', () => {
  expect(parseSecretFilter({})).toMatchObject({ clientSide: false });
  expect(parseSecretFilter({ name: 'npm/token' })).toMatchObject({
    serverName: 'npm/token',
    clientSide: false,
  });
  expect(parseSecretFilter({ name: 'npm/*' })).toMatchObject({ clientSide: true });
  expect(parseSecretFilter({ name: 'npm/*' }).serverName).toBeUndefined();
  expect(parseSecretFilter({ type: 'generic' })).toMatchObject({ clientSide: true });
});

test('type, name and metadata conditions combine, and lists match by element', () => {
  expect(names({ type: 'apple*' })).toEqual(['TEAM/1f2e', 'TEAM/DISTRIBUTION']);
  expect(names({ metadata: ['bundleIDs=com.example.app'] })).toEqual(['TEAM/1f2e']);
  expect(names({ metadata: ['bundleIDs=*.widget'] })).toEqual(['TEAM/1f2e']);
  expect(names({ metadata: ['teamID=TEAM', 'serialNumber'] })).toEqual(['TEAM/DISTRIBUTION']);
  expect(names({ name: 'TEAM/*', type: 'appleCertificate' })).toEqual(['TEAM/DISTRIBUTION']);
  expect(names({ metadata: ['retries=3'] })).toEqual(['npm/token']);
  expect(names({ metadata: ['nested={"a":1}'] })).toEqual(['npm/token']);
  expect(names({ metadata: ['registry=pypi'] })).toEqual([]);
  expect(() => parseSecretFilter({ metadata: ['=value'] })).toThrow('KEY=VALUE');
});

test('metadata renders one key per line with lists joined', () => {
  expect(formatSecretMetadata(profile.metadata)).toBe(
    'bundleIDs=com.example.app,com.example.app.widget\nteamID=TEAM\nexpirationDate=2027-11-29',
  );
});
