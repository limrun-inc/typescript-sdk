// Browser build of app-archive.ts: app archives are read from the local file system.
import { nodeOnlyFunction } from './internal/node-only';

export const extractZipToDirectory = nodeOnlyFunction('extractZipToDirectory');
export const extractAppArchiveToStablePath = nodeOnlyFunction('extractAppArchiveToStablePath');
export const prepareAppBundlePath = nodeOnlyFunction('Preparing a local app bundle');
export const watchAppArchive = nodeOnlyFunction('Watching a local app archive');
