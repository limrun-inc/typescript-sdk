// Browser build of download-file.ts: a page has no local path to save to. Failing before the
// request also saves downloading a recording only to drop it.
import { nodeOnlyFunction } from './node-only';

export const downloadFileToLocalPath = nodeOnlyFunction('Downloading to a local path (saveTo.localPath)');
