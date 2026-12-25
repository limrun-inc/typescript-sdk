import { Flags } from '@oclif/core';
import * as apple from '@limrun/apple-auth';
import { generateAppleSigningKeyAndCSR, exportAppleCertificateP12 } from '@limrun/apple-auth';
import { appleAction } from '../../../lib/store-action-command';
import { readFile } from 'node:fs/promises';
import { savePrivateFile, downloadBytes, savePrivateFiles } from '../../../lib/store-output';
import { BaseCommand } from '../../../base-command';

// lim ios apple actions for signing certificates and the local key, CSR and p12 they need.

const listCertificates = appleAction({
  summary: 'List certificates',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    'certificate-kind': Flags.string({
      description: 'development or distribution certificate.',
      options: ['development', 'distribution'],
    }),
  },
  run: async (context, flags) =>
    apple.listAppleCertificates({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      certificateKind: flags['certificate-kind'] as apple.AppleCertificateKind | undefined,
    }),
});

const createCertificate = appleAction({
  summary: 'Create certificate',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    'certificate-kind': Flags.string({
      description: 'development or distribution certificate.',
      options: ['development', 'distribution'],
    }),
    csr: Flags.string({ description: 'Path to a PEM certificate signing request.', required: true }),
  },
  run: async (context, flags) =>
    apple.createAppleCertificate({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      certificateKind: flags['certificate-kind'] as apple.AppleCertificateKind | undefined,
      csrPEM: await readFile(flags.csr, 'utf8'),
    }),
});

const downloadCertificate = appleAction({
  summary: 'Download certificate',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    'certificate-kind': Flags.string({
      description: 'development or distribution certificate.',
      options: ['development', 'distribution'],
    }),
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
    output: Flags.string({
      description: 'Destination file. Must not exist; written with mode 0600.',
      required: true,
    }),
  },
  run: async (context, flags) =>
    savePrivateFile(flags.output, async () =>
      downloadBytes(
        await apple.downloadAppleCertificate({
          relay: context.relay,
          teamId: context.team!.teamId,
          platform: flags.platform as 'ios' | 'mac' | undefined,
          certificateKind: flags['certificate-kind'] as apple.AppleCertificateKind | undefined,
          certificateId: flags.id,
        }),
      ),
    ),
});

const deleteCertificate = appleAction({
  summary: 'Delete certificate',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    'certificate-kind': Flags.string({
      description: 'development or distribution certificate.',
      options: ['development', 'distribution'],
    }),
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
  },
  run: async (context, flags) =>
    apple.deleteAppleCertificate({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      certificateKind: flags['certificate-kind'] as apple.AppleCertificateKind | undefined,
      certificateId: flags.id,
    }),
});

const ensureCertificate = appleAction({
  summary: "Ensure a signing certificate, saved in your organization's Limrun secrets",
  flags: {
    'certificate-kind': Flags.string({
      description: 'development or distribution certificate.',
      options: ['development', 'distribution'],
    }),
    'common-name': Flags.string({ description: 'Certificate common name.' }),
  },
  run: async (context, flags) => {
    const result = await apple.ensureAppleCertificateSecret({
      relay: context.relay,
      teamId: context.team!.teamId,
      secretStore: context.store,
      certificateKind: flags['certificate-kind'] as apple.AppleCertificateKind | undefined,
      commonName: flags['common-name'],
    });
    return {
      certificateId: result.certificateId,
      created: result.created,
      secret: result.secret.name,
    };
  },
});

class GenerateAppleSigningKey extends BaseCommand {
  static summary = 'Generate a local signing key and certificate signing request';
  static flags = {
    ...BaseCommand.baseFlags,
    'common-name': Flags.string({ description: 'CSR common name.', required: true }),
    email: Flags.string({ description: 'CSR email address.' }),
    'private-key-output': Flags.string({
      description: 'Destination PKCS8 DER private key. Must not exist.',
      required: true,
    }),
    'csr-output': Flags.string({ description: 'Destination PEM CSR. Must not exist.', required: true }),
  };
  async run(): Promise<void> {
    const { flags } = await this.parse(GenerateAppleSigningKey);
    this.setParsedFlags(flags);
    await savePrivateFiles([flags['private-key-output'], flags['csr-output']], async () => {
      const material = await generateAppleSigningKeyAndCSR({
        commonName: flags['common-name'],
        emailAddress: flags.email,
      });
      return [Buffer.from(material.privateKeyPKCS8Base64, 'base64'), material.csrPEM];
    });
    this.outputJson({ privateKeyOutput: flags['private-key-output'], csrOutput: flags['csr-output'] });
  }
}

class ExportAppleCertificateP12 extends BaseCommand {
  static summary = 'Combine a local PKCS8 signing key and DER certificate into a P12';
  static flags = {
    ...BaseCommand.baseFlags,
    'private-key': Flags.string({
      description: 'PKCS8 DER private key from generate-signing-key.',
      required: true,
    }),
    certificate: Flags.string({ description: 'DER certificate from download-certificate.', required: true }),
    'password-file': Flags.string({
      description: 'File containing the P12 password. A trailing newline is removed.',
      required: true,
    }),
    'friendly-name': Flags.string({ description: 'P12 friendly name.' }),
    output: Flags.string({ description: 'Destination P12. Must not exist.', required: true }),
  };
  async run(): Promise<void> {
    const { flags } = await this.parse(ExportAppleCertificateP12);
    this.setParsedFlags(flags);
    const output = await savePrivateFile(flags.output, async () => {
      const password = (await readFile(flags['password-file'], 'utf8')).replace(/\r?\n$/, '');
      const p12 = exportAppleCertificateP12({
        privateKeyPKCS8Base64: (await readFile(flags['private-key'])).toString('base64'),
        certificateBase64: (await readFile(flags.certificate)).toString('base64'),
        password,
        friendlyName: flags['friendly-name'],
      });
      return Buffer.from(p12, 'base64');
    });
    this.outputJson(output);
  }
}

export const COMMANDS = {
  'ios:apple:list-certificates': listCertificates,
  'ios:apple:create-certificate': createCertificate,
  'ios:apple:download-certificate': downloadCertificate,
  'ios:apple:delete-certificate': deleteCertificate,
  'ios:apple:ensure-certificate': ensureCertificate,
  'ios:apple:generate-signing-key': GenerateAppleSigningKey,
  'ios:apple:export-certificate-p12': ExportAppleCertificateP12,
};
