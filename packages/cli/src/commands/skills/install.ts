import fs from 'fs';
import path from 'path';
import { Command, Flags } from '@oclif/core';
import {
  AGENTS,
  AGENT_IDS,
  detectAdoptedAgents,
  selectDefaultSkills,
  type AgentId,
  type AgentSpec,
  type Scope,
  targetSkillDir,
  planSkillDirectoryCopy,
  applySkillDirectoryCopy,
} from '../../lib/skills';
import { addSdkGuidesPointer, type InstructionsResult } from '../../lib/agent-instructions';
import { scanSkillHints } from '../../lib/project-detection';
import {
  loadBundledSkills,
  loadRemoteSkills,
  type LoadedRemoteSkills,
  type RemoteSkill,
} from '../../lib/remote-skills';
import { captureTelemetryInBackground, telemetryErrorCategory } from '../../lib/telemetry';

type SkillName = string;
const SKIPPED_REASON_KEPT = 'existing skill directory differs; kept because --keep-existing was passed';

type Status = 'installed' | 'updated' | 'unchanged' | 'skipped';

interface PlannedTarget {
  skill: SkillName;
  agent: AgentSpec;
  scope: Scope;
  source: string;
  target: string;
  kind: 'install' | 'unchanged' | 'conflict';
}

interface ResultRow {
  skill: SkillName;
  agent: AgentId;
  scope: Scope;
  path: string;
  status: Status;
  reason?: string;
}

function uniqueSkillNames(values: string[], availableSkills: RemoteSkill[]): SkillName[] {
  const validNames = availableSkills.map((skill) => skill.name);
  const skills: SkillName[] = [];
  for (const value of values) {
    if (!validNames.includes(value)) {
      throw new Error(`Unknown skill "${value}". Valid skills: ${validNames.join(', ')}`);
    }
    if (!skills.includes(value)) {
      skills.push(value);
    }
  }
  return skills;
}

function humanPath(absolutePath: string, scope: Scope): string {
  if (scope !== 'project') {
    return absolutePath;
  }
  const relative = path.relative(process.cwd(), absolutePath);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    return absolutePath;
  }
  return relative;
}

function statusLabel(status: Status): string {
  switch (status) {
    case 'installed':
      return 'Installed';
    case 'updated':
      return 'Updated';
    case 'unchanged':
      return 'Unchanged';
    case 'skipped':
      return 'Skipped';
  }
}

export default class SkillsInstall extends Command {
  static summary = 'Install Limrun skills for AI coding agents';
  static description =
    'Install the Limrun skills into the native skills directory for each agent (Claude Code, Cursor, Codex). The skills come with lim and match its commands; use --ref to fetch another release version or a full commit SHA from limrun-inc/skills. By default all skills are installed for all agents; in project scope, Bazel and Detox skills are only included when the folder scan finds matching clues, while global installs include every skill. An existing skills structure (e.g. .claude/skills/) is adopted instead of creating directories for every agent. Existing skill directories with different content are updated in place; review the change in your VCS diff, or pass --keep-existing to leave them untouched. When the project depends on @limrun/api, a marked block in its AGENTS.md also points agents at the guides inside that package; an existing CLAUDE.md that does not import AGENTS.md gets the same block. Pass --no-agents-md to leave both files alone. To update skills you installed before, use lim skills sync.';
  static examples = [
    '<%= config.bin %> skills install',
    '<%= config.bin %> skills install --ref 0.1.17',
    '<%= config.bin %> skills install --ref <full-commit-sha>',
    '<%= config.bin %> skills install --agents claude --agents cursor',
    '<%= config.bin %> skills install --agents cursor --skills limrun-xcode --skills limrun-ios-simulator',
    '<%= config.bin %> skills install --keep-existing',
    '<%= config.bin %> skills install --no-agents-md',
    '<%= config.bin %> skills install --agents codex --scope global',
  ];
  static flags = {
    ref: Flags.string({
      description:
        'Skills release version, with or without the v prefix, or a full 40-character commit SHA. Branch names are not accepted. Defaults to the skills that come with lim.',
    }),
    agents: Flags.string({
      description:
        'Target agent. Repeat to pick multiple. Defaults to agents with an existing skills directory, or all agents when none exists.',
      multiple: true,
      options: AGENT_IDS,
    }),
    skills: Flags.string({
      description:
        'Limrun skill to install. Repeat to pick multiple. Defaults to all skills; in project scope, Bazel/Detox skills are included only when the folder scan finds matching clues.',
      multiple: true,
    }),
    scope: Flags.string({
      description: 'Install scope.',
      options: ['project', 'global'],
      default: 'project',
    }),
    'keep-existing': Flags.boolean({
      description:
        'Keep existing skill directories that differ from the selected version instead of updating them.',
      default: false,
    }),
    'agents-md': Flags.boolean({
      description:
        'In a project that depends on @limrun/api, point AGENTS.md at the guides inside that package. Project scope only.',
      default: true,
      allowNo: true,
    }),
    json: Flags.boolean({
      description: 'Emit structured JSON output.',
      default: false,
    }),
    quiet: Flags.boolean({
      description: 'Suppress non-result output.',
      default: false,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(SkillsInstall);

    const verbose = !flags.json && !flags.quiet;
    const scope = flags.scope as Scope;

    let skills: SkillName[] = [];
    let source: LoadedRemoteSkills | undefined;

    captureTelemetryInBackground('skills_install_started', {
      entrypoint: 'skills_command',
      scope,
      explicit_skill_selection: Boolean(flags.skills?.length),
      explicit_agent_selection: Boolean(flags.agents?.length),
    });
    try {
      if (flags.ref === undefined) {
        source = loadBundledSkills();
      } else {
        if (verbose) process.stderr.write(`Fetching Limrun skills at ${flags.ref}...\n`);
        source = await loadRemoteSkills({ ref: flags.ref });
      }
      const availableSkills = source.skills;
      if (availableSkills.length === 0) {
        this.error(`No Limrun skills found in ${source.owner}/${source.repo}@${source.commit}.`, {
          exit: 1,
        });
      }

      if (flags.skills && flags.skills.length > 0) {
        skills = uniqueSkillNames(flags.skills, availableSkills);
      } else if (scope === 'global') {
        // Global installs are not tied to a project folder, so the folder
        // scan does not apply: install every skill.
        skills = availableSkills.map((skill) => skill.name);
      } else {
        const hints = scanSkillHints(process.cwd());
        const selection = selectDefaultSkills(
          availableSkills.map((skill) => skill.name),
          hints,
        );
        skills = selection.selected;
        if (verbose) {
          for (const excluded of selection.excluded) {
            process.stderr.write(`Skipping ${excluded.name}: ${excluded.reason}.\n`);
          }
        }
      }

      if (skills.length === 0) {
        this.error(`No Limrun skills found in ${source.owner}/${source.repo}@${source.commit}.`, {
          exit: 1,
        });
      }

      let agents: AgentId[];
      if (flags.agents && flags.agents.length > 0) {
        agents = Array.from(new Set(flags.agents)) as AgentId[];
      } else {
        const adopted = detectAdoptedAgents(scope);
        if (adopted.length > 0) {
          agents = adopted;
          if (verbose) {
            process.stderr.write(
              `Found existing skills structure for ${adopted
                .map((id) => AGENTS[id].displayName)
                .join(', ')}; installing only there.\n`,
            );
          }
        } else {
          agents = [...AGENT_IDS];
        }
      }

      const sources = new Map<SkillName, string>();
      for (const skill of skills) {
        const sourceSkill = availableSkills.find((availableSkill) => availableSkill.name === skill);
        if (!sourceSkill || !fs.existsSync(sourceSkill.sourceDir)) {
          this.error(`Skill source missing for "${skill}".`, { exit: 1 });
        }
        sources.set(skill, sourceSkill.sourceDir);
      }

      // Phase 1: Plan.
      const planned: PlannedTarget[] = [];
      for (const skill of skills) {
        const sourceDir = sources.get(skill)!;
        for (const id of agents) {
          const agent = AGENTS[id];
          const target = targetSkillDir(agent, scope, skill);
          const { kind } = planSkillDirectoryCopy(sourceDir, target);
          planned.push({ skill, agent, scope, source: sourceDir, target, kind });
        }
      }

      // Phase 2: Apply. Differing targets are updated in place by default so
      // installs always converge on the selected skills; the previous
      // content stays reviewable in the user's VCS diff. --keep-existing opts
      // out and leaves differing directories untouched.
      const results: ResultRow[] = [];
      let anyUpdated = false;
      // Several agents can share one skills directory (Cursor and Codex both
      // read .agents/skills/), so each target is written once.
      const written = new Map<string, { status: Status; reason?: string }>();
      for (const t of planned) {
        let status: Status;
        let reason: string | undefined;
        const earlier = written.get(t.target);
        if (earlier) {
          ({ status, reason } = earlier);
        } else if (t.kind === 'unchanged') {
          status = 'unchanged';
        } else if (t.kind === 'conflict' && flags['keep-existing']) {
          status = 'skipped';
          reason = SKIPPED_REASON_KEPT;
        } else {
          applySkillDirectoryCopy(t.source, t.target);
          status = t.kind === 'conflict' ? 'updated' : 'installed';
          anyUpdated = anyUpdated || status === 'updated';
        }
        written.set(t.target, { status, ...(reason ? { reason } : {}) });
        results.push({
          skill: t.skill,
          agent: t.agent.id,
          scope: t.scope,
          path: t.target,
          status,
          ...(reason ? { reason } : {}),
        });
      }

      if (verbose && anyUpdated) {
        process.stderr.write(
          'Updated skill directories that had local changes. Review the diff in version control and ask your agent to reconcile if needed, or re-run with --keep-existing to leave them untouched.\n',
        );
      }

      const instructions =
        scope === 'project' && flags['agents-md'] ? addSdkGuidesPointer(process.cwd()) : [];

      this.emitOutput(results, instructions, flags, skills, source);
      captureTelemetryInBackground('skills_install_succeeded', {
        entrypoint: 'skills_command',
        scope,
        skill_count: skills.length,
        agent_count: new Set(results.map((result) => result.agent)).size,
        installed_count: results.filter((result) => result.status === 'installed').length,
        updated_count: results.filter((result) => result.status === 'updated').length,
        unchanged_count: results.filter((result) => result.status === 'unchanged').length,
        skipped_count: results.filter((result) => result.status === 'skipped').length,
      });
    } catch (err) {
      captureTelemetryInBackground('skills_install_failed', {
        entrypoint: 'skills_command',
        scope,
        skill_count: skills.length,
        error_category: telemetryErrorCategory(err),
      });
      throw err;
    } finally {
      source?.cleanup?.();
    }
  }

  private emitOutput(
    results: ResultRow[],
    instructions: InstructionsResult[],
    flags: { json: boolean; quiet: boolean },
    skills: SkillName[],
    source: LoadedRemoteSkills,
  ): void {
    if (flags.json) {
      this.log(
        JSON.stringify(
          {
            ...(skills.length === 1 ? { skill: skills[0] } : {}),
            skills,
            source: {
              repository: `${source.owner}/${source.repo}`,
              ref: source.ref,
              commit: source.commit,
            },
            results,
            instructions,
          },
          null,
          2,
        ),
      );
      return;
    }
    if (flags.quiet) {
      return;
    }

    // Human summary: one line per skill, with all target folders combined.
    this.log('');
    this.log('  Limrun skills');
    this.log(`  Source: ${source.owner}/${source.repo}@${source.ref} (${source.commit})`);
    const bySkill = new Map<SkillName, ResultRow[]>();
    for (const r of results) {
      const rows = bySkill.get(r.skill);
      if (rows) {
        rows.push(r);
      } else {
        bySkill.set(r.skill, [r]);
      }
    }
    const skillColWidth = Math.max(...results.map((r) => r.skill.length), 'Skill'.length);
    for (const [skill, rows] of bySkill) {
      const skillLabel = skill.padEnd(skillColWidth);
      // The skill name already leads the line, so list the parent skills
      // directories instead of repeating <dir>/<skill> for every folder.
      const folders = rows.map((r) => humanPath(path.dirname(r.path), r.scope));
      const uniformStatus = rows.every((r) => r.status === rows[0]!.status) ? rows[0]!.status : undefined;
      if (uniformStatus) {
        const reason = rows[0]!.reason ? `  (${rows[0]!.reason})` : '';
        this.log(`    ${skillLabel}  ->  ${folders.join(', ')}    ${statusLabel(uniformStatus)}${reason}`);
      } else {
        const annotated = rows.map((r, i) => `${folders[i]} (${statusLabel(r.status).toLowerCase()})`);
        this.log(`    ${skillLabel}  ->  ${annotated.join(', ')}`);
      }
    }
    for (const { path: file, status, reason } of instructions) {
      const label = status === 'added' ? 'Added the @limrun/api guides' : statusLabel(status);
      this.log(`    ${humanPath(file, 'project')}    ${label}${reason ? `  (${reason})` : ''}`);
    }
    this.log('');
  }
}
