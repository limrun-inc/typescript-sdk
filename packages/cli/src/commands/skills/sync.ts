import path from 'node:path';
import { Command, Flags } from '@oclif/core';
import { findInstalledSkills, type InstalledSkill } from '../../lib/installed-skills';
import { applySkillDirectoryCopy } from '../../lib/skills';
import { captureTelemetry } from '../../lib/telemetry';

type SyncStatus = 'updated' | 'unchanged' | 'edited' | 'newer' | 'npx';

const NOTES: Record<SyncStatus, string> = {
  updated: 'Updated',
  unchanged: 'Up to date',
  edited: 'Kept: you edited it. Replace it with --force',
  newer: 'Kept: newer than this lim',
  npx: 'Kept: update it with npx skills update',
};

function statusOf(skill: InstalledSkill, force: boolean): SyncStatus {
  if (skill.state === 'current') return 'unchanged';
  if (skill.managedByNpx) return 'npx';
  if (skill.state === 'newer') return 'newer';
  return skill.state === 'edited' && !force ? 'edited' : 'updated';
}

export default class SkillsSync extends Command {
  static summary = 'Update the Limrun skills you installed';
  static description =
    'Update the Limrun skills in this project, and the global ones, to the versions that come with this lim. Nothing new is installed. Skills you edited are kept unless you pass --force, and so are skills that a newer lim or npx skills installed.';
  static examples = ['<%= config.bin %> skills sync', '<%= config.bin %> skills sync --force'];
  static flags = {
    force: Flags.boolean({ description: 'Also replace skills you edited.', default: false }),
    json: Flags.boolean({ description: 'Emit structured JSON output.', default: false }),
    quiet: Flags.boolean({ description: 'Suppress non-result output.', default: false }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(SkillsSync);
    const { projectRoot, skills } = findInstalledSkills();
    const results = skills.map((skill) => {
      const status = statusOf(skill, flags.force);
      if (status === 'updated') applySkillDirectoryCopy(skill.sourceDir, skill.dir);
      return { skill: skill.name, path: skill.dir, status };
    });

    if (flags.json) {
      this.log(JSON.stringify({ results }, null, 2));
    } else if (!flags.quiet) {
      if (results.length === 0) this.log('No Limrun skills found here. Run: lim skills install');
      for (const { path: dir, status } of results) {
        const relative = projectRoot ? path.relative(projectRoot, dir) : dir;
        this.log(`${relative.startsWith('..') ? dir : relative}  ${NOTES[status]}`);
      }
    }
    await captureTelemetry('skills_install_succeeded', {
      entrypoint: 'skills_sync_command',
      skill_count: results.length,
      updated_count: results.filter(({ status }) => status === 'updated').length,
    });
  }
}
