// Browser build of folder-sync.ts: syncing reads a local folder and patches it with xdelta3.
import { nodeOnlyFunction } from './internal/node-only';

export const encodeXdelta3Patch = nodeOnlyFunction('encodeXdelta3Patch');
export const syncFolder = nodeOnlyFunction('Syncing a local folder');
