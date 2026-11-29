import { projectIdentity } from '@limrun/api';
import { type BuildSnapshotConfig, type CacheFlags, parseSnapshotConfig } from './cache';

/** Explicit settings keep their semantics, including restore-only snapshots. */
export function projectSnapshotConfig(
  flags: CacheFlags,
  projectPath: string,
  kind: 'xcode' | 'gradle' = 'xcode',
): BuildSnapshotConfig | undefined {
  const explicit = parseSnapshotConfig(flags);
  if (flags['no-snapshot'] || (explicit && (explicit.key || !explicit.ttlSeconds))) return explicit;
  const key = projectSnapshotKey(projectPath);
  // Gradle stores keys under shared/ within the 255-character limit and reserves folder names.
  if (key && (kind === 'xcode' || (key.length <= 248 && !/^(shared|users)\//.test(key)))) {
    return { ...explicit, key };
  }
  if (explicit?.ttlSeconds)
    throw new Error('Could not derive a snapshot key. Pass --snapshot-key with --snapshot-ttl.');
  return undefined;
}

/** Share snapshots across clones and worktrees without including local paths or credentials. */
export function projectSnapshotKey(projectPath: string): string | undefined {
  const project = projectIdentity(projectPath);
  if (!project) return undefined;
  const key = project.directory ? `${project.repository}/${project.directory}` : project.repository;
  // Match the API's key bounds. Unrepresentable identities need an explicit key.
  return key.length <= 255 && /^[A-Za-z0-9._+/:@#-]+$/.test(key) ? key : undefined;
}
