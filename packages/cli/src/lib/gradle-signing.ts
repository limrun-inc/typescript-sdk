import * as fs from 'node:fs';
import * as path from 'node:path';

import type { GradleSigningConfig } from '@limrun/api';

import { generateAndroidSigningKey } from './android-keystore';
import type Limrun from '@limrun/api';

import {
  ANDROID_SIGNING_KEY_TYPE,
  androidUploadKeySecretName,
  LimrunSigningSecretStore,
} from './limrun-signing-store';

/** A keystore passed with the request, as read from a --keystore file. */
export type InlineGradleSigning = Extract<GradleSigningConfig, { keystoreBase64: string }>;

const signingFields = ['keystoreBase64', 'keystorePassword', 'keyAlias', 'keyPassword'] as const;

/**
 * Resolves the Android applicationId that names the escrowed signing key.
 * Precedence: explicit flag, Expo app config, Gradle build script. The
 * file probes are heuristics; --application-id is the escape hatch.
 */
export function resolveApplicationId(opts: {
  explicit?: string;
  syncPath: string;
  expoAppDir?: string;
  projectPath?: string;
}): string {
  if (opts.explicit) {
    return opts.explicit;
  }
  const fromExpo = expoAndroidPackage(path.join(opts.syncPath, opts.expoAppDir ?? '.'));
  if (fromExpo) {
    return fromExpo;
  }
  // Probe the explicit gradle root first, then the conventional bare
  // React Native layout (android/), which users rarely spell out because
  // the server auto-discovers it.
  for (const root of [...new Set([opts.projectPath ?? '.', 'android'])]) {
    const fromGradle = gradleApplicationId(path.join(opts.syncPath, root));
    if (fromGradle) {
      return fromGradle;
    }
  }
  throw new Error(
    'Cannot determine the Android application ID for signing. Pass --application-id <id> (the value of android.package in app.json, or applicationId in app/build.gradle).',
  );
}

function expoAndroidPackage(appDir: string): string | undefined {
  try {
    const raw = fs.readFileSync(path.join(appDir, 'app.json'), 'utf8');
    const parsed = JSON.parse(raw) as { expo?: { android?: { package?: string } } };
    return parsed.expo?.android?.package || undefined;
  } catch {
    return undefined;
  }
}

// Keep in sync with the Go daemon's analyzeModuleVersionCode heuristic
// (limrun repo, pkg/gradlebuild/versioncode.go); a fix here without the
// mirror strands the server.
function gradleApplicationId(gradleRoot: string): string | undefined {
  for (const candidate of ['app/build.gradle', 'app/build.gradle.kts']) {
    let content: string;
    try {
      content = fs.readFileSync(path.join(gradleRoot, candidate), 'utf8');
    } catch {
      continue;
    }
    // Matches both Groovy (applicationId "com.x") and Kotlin DSL
    // (applicationId = "com.x"), skipping line comments so a commented-out
    // previous ID cannot shadow the live one. First live match wins;
    // flavor-specific overrides are out of heuristic scope.
    for (const line of content.split('\n')) {
      const code = line.split('//', 1)[0];
      const match = code.match(/applicationId\s*=?\s*["']([A-Za-z0-9_.]+)["']/);
      if (match) {
        return match[1];
      }
    }
  }
  return undefined;
}

/**
 * Reads a bring-your-own keystore file into the wire signing shape. The
 * flag validator guarantees the passwords and alias are set; the checks
 * here keep that invariant local instead of relying on call-site order.
 */
export function readProvidedSigning(flags: {
  keystore: string;
  keystorePassword?: string;
  keyAlias?: string;
  keyPassword?: string;
}): InlineGradleSigning {
  const { keystorePassword, keyAlias, keyPassword } = flags;
  if (keystorePassword === undefined || keyAlias === undefined || keyPassword === undefined) {
    throw new Error(
      'Signing with your own key requires --keystore-password, --key-alias and --key-password.',
    );
  }
  let keystore: Buffer;
  try {
    keystore = fs.readFileSync(flags.keystore);
  } catch (err) {
    throw new Error(
      `Cannot read the keystore file ${flags.keystore}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (keystore.length === 0) {
    throw new Error(`The keystore file ${flags.keystore} is empty.`);
  }
  return {
    keystoreBase64: keystore.toString('base64'),
    keystorePassword,
    keyAlias,
    keyPassword,
  };
}

export type EscrowedSigning = {
  /** A reference the build resolves itself, so the key never reaches this computer. */
  signing: GradleSigningConfig;
  /** `secret:<target>:read`, which the instance role needs to sign with the key. */
  permission: string;
  /** True when this invocation created the key; false when it already existed. */
  created: boolean;
};

/**
 * Finds the organization's upload key for the application in Limrun secret
 * storage, generating and saving one on first use. Concurrent first builds
 * agree on one key: only the caller that creates the secret writes a value.
 */
export async function resolveEscrowedSigning(
  client: Limrun,
  applicationId: string,
  store = new LimrunSigningSecretStore(client),
): Promise<EscrowedSigning> {
  const name = androidUploadKeySecretName(applicationId);
  const target = `name/${name}`;
  const reference = { signing: { keystoreSecret: target }, permission: `secret:${target}:read` };
  const existing = await store.ready(name);
  if (existing) {
    if (existing.type !== ANDROID_SIGNING_KEY_TYPE) {
      throw new Error(`The secret ${name} holds a ${existing.type}, not an Android upload key.`);
    }
    return { ...reference, created: false };
  }
  const { created } = await store.create(
    ANDROID_SIGNING_KEY_TYPE,
    name,
    generateAndroidSigningKey(applicationId),
  );
  return { ...reference, created };
}

/**
 * Saves a user-provided key as the application's upload key. Refuses to
 * proceed when a DIFFERENT key is already saved: silently signing with
 * either key would surprise someone, and replacing an upload key is not a
 * side effect a build command should have.
 */
export async function saveProvidedKey(
  client: Limrun,
  applicationId: string,
  provided: InlineGradleSigning,
  store = new LimrunSigningSecretStore(client),
): Promise<boolean> {
  const data = {
    keystoreBase64: provided.keystoreBase64,
    keystorePassword: provided.keystorePassword,
    keyAlias: provided.keyAlias,
    keyPassword: provided.keyPassword,
  };
  const result = await store.create(
    ANDROID_SIGNING_KEY_TYPE,
    androidUploadKeySecretName(applicationId),
    data,
  );
  if (!result.created && !signingFields.every((f) => result.secret.data[f] === data[f])) {
    throw new Error(
      `The organization already has a different upload key saved for ${applicationId}. ` +
        'Builds with --sign use that key; drop --save-key to sign with the provided keystore for this build only.',
    );
  }
  return result.created;
}
