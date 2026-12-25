import fs from 'fs';
import path from 'path';
import type { XctestSummaryEvent } from '@limrun/api';

/** xcodebuild's exit status when tests fail. */
export const TEST_FAILED_EXIT = 65;

/**
 * The `.xctestrun` to run, relative to the products folder: the one named, or the only one in
 * the folder. An error message when it cannot be chosen.
 */
export function chooseXctestrun(
  productsDir: string,
  requested: string | undefined,
): { name: string } | { error: string } {
  if (requested) {
    const resolved = path.resolve(productsDir, requested);
    const relative = path.relative(productsDir, resolved);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      return { error: `The .xctestrun must be inside ${productsDir}: ${requested}` };
    }
    if (!fs.existsSync(resolved)) return { error: `No such .xctestrun: ${resolved}` };
    return { name: relative.split(path.sep).join('/') };
  }
  const found = fs.readdirSync(productsDir).filter((name) => name.endsWith('.xctestrun'));
  if (found.length === 1) return { name: found[0]! };
  if (found.length === 0) {
    return {
      error: `No .xctestrun in ${productsDir}. Pass the products folder of xcodebuild build-for-testing, such as <DerivedData>/Build/Products.`,
    };
  }
  return {
    error: `${productsDir} holds several .xctestrun files; choose one with --xctestrun: ${found.join(', ')}`,
  };
}

/** True when the run finished every test and none failed. */
export function xctestSucceeded(summary: XctestSummaryEvent | undefined): boolean {
  return Boolean(summary && summary.failed === 0 && summary.planFinished);
}
