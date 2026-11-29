// @ts-check
// Bundles the built package the way a web app does and fails if that pulls in anything browsers
// lack: a Node built-in or one of the Node-only packages. The package.json `browser` map is what
// keeps them out; this check catches a new import that goes around it.
const esbuild = require('esbuild');
const path = require('path');

const distDir = path.resolve(__dirname, '..', '..', 'dist');
const nodeOnlyPackages = [
  'ws',
  'undici',
  'https-proxy-agent',
  'proxy-from-env',
  'yauzl',
  '@limrun/xdelta3-wasm',
];

async function check(entry) {
  const result = await esbuild.build({
    entryPoints: [path.join(distDir, entry)],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'esm',
    metafile: true,
    logLevel: 'silent',
  });
  const offenders = Object.keys(result.metafile.inputs).filter((input) =>
    nodeOnlyPackages.some((pkg) => input.includes(`node_modules/${pkg}/`)),
  );
  if (offenders.length) {
    throw new Error(`${entry} pulls Node-only packages into a browser bundle:\n  ${offenders.join('\n  ')}`);
  }
}

(async () => {
  try {
    await check('index.mjs');
    await check('index.js');
  } catch (err) {
    const errors = /** @type {any} */ (err).errors;
    if (errors) {
      const messages = await esbuild.formatMessages(errors, { kind: 'error' });
      console.error(messages.join('\n'));
    } else {
      console.error(/** @type {Error} */ (err).message);
    }
    console.error('The SDK must bundle for browsers; see src/internal/node-builtins.ts.');
    process.exit(1);
  }
})();
