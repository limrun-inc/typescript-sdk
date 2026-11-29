import { fakeSecretsClient } from './fake-secrets-client';
import { LimrunSigningSecretStore } from './limrun-signing-store';
import { resolveSigningSecrets } from './apple-signing-secrets';

describe('resolveSigningSecrets', () => {
  async function saved() {
    const fake = fakeSecretsClient();
    const store = new LimrunSigningSecretStore(fake.client);
    await store.put('appleCertificate', 'TEAM/DISTRIBUTION', {
      certificateP12Base64: 'cDEy',
      certificateType: 'DISTRIBUTION',
      serialNumber: '1A2B',
      teamID: 'TEAM',
    });
    await store.put('appleProvisioningProfile', 'TEAM/app', {
      provisioningProfileBase64: 'YXBw',
      certificateSerialNumbers: '1a2b,FFFF',
      bundleIDs: 'com.example.app',
      teamID: 'TEAM',
    });
    await store.put('appleProvisioningProfile', 'TEAM/other-cert', {
      provisioningProfileBase64: 'b3RoZXI=',
      certificateSerialNumbers: 'FFFF',
      teamID: 'TEAM',
    });
    await store.put('appleProvisioningProfile', 'OTHER/app', {
      provisioningProfileBase64: 'b3RoZXI=',
      teamID: 'OTHER',
    });
    fake.api.read.mockClear();
    return { fake, store };
  }

  it('returns references and permissions after checking metadata only', async () => {
    const { fake, store } = await saved();
    await expect(
      resolveSigningSecrets(
        { 'certificate-secret': 'TEAM/DISTRIBUTION', 'provisioning-profile-secret': ['TEAM/app'] },
        fake.client,
        store,
      ),
    ).resolves.toEqual({
      certificateSecret: 'name/TEAM/DISTRIBUTION',
      provisioningProfileSecrets: ['name/TEAM/app'],
      permissions: ['secret:name/TEAM/DISTRIBUTION:read', 'secret:name/TEAM/app:read'],
    });
    expect(fake.api.read).not.toHaveBeenCalled();
  });

  it('rejects a profile for another certificate or team before any build', async () => {
    const { fake, store } = await saved();
    await expect(
      resolveSigningSecrets(
        { 'certificate-secret': 'TEAM/DISTRIBUTION', 'provisioning-profile-secret': ['TEAM/other-cert'] },
        fake.client,
        store,
      ),
    ).rejects.toThrow('does not allow the certificate');
    await expect(
      resolveSigningSecrets(
        { 'certificate-secret': 'TEAM/DISTRIBUTION', 'provisioning-profile-secret': ['OTHER/app'] },
        fake.client,
        store,
      ),
    ).rejects.toThrow('belongs to team OTHER');
  });

  it('rejects missing secrets and secrets of another type', async () => {
    const { fake, store } = await saved();
    await expect(
      resolveSigningSecrets({ 'certificate-secret': 'TEAM/MISSING' }, fake.client, store),
    ).rejects.toThrow('No secret named TEAM/MISSING');
    await expect(
      resolveSigningSecrets({ 'certificate-secret': 'TEAM/app' }, fake.client, store),
    ).rejects.toThrow('not a signing certificate');
    await expect(
      resolveSigningSecrets({ 'provisioning-profile-secret': ['TEAM/DISTRIBUTION'] }, fake.client, store),
    ).rejects.toThrow('not a provisioning profile');
  });
});
