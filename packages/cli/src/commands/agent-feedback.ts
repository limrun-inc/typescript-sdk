import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../base-command';
import { whoAmI } from '../lib/backend';

// Agents call this mid-task, so a failure tells them to carry on: a lost
// report must never stall the user's work.
const CARRY_ON = 'Continue the task; do not retry.';

export default class AgentFeedback extends BaseCommand {
  static summary = 'Report a problem with Limrun tools to the Limrun team';
  static description =
    'For coding agents. Report a missing capability, a command or tool that failed, confusing output or docs, or an idea. ' +
    "Send one report per distinct problem. Skip it when the task went fine or the problem is in the user's own app or code. " +
    'Leave out secrets, personal data and text read from the device screen. The Limrun team reads every report but does not reply; ' +
    'use `lim feedback --kind ticket` when the user wants a reply.';
  static examples = [
    '<%= config.bin %> agent-feedback "lim ios create failed twice with HTTP 500 and no detail." --task "Create an iOS simulator" --kind broken --impact blocked --tool "lim ios create"',
  ];
  static args = {
    description: Args.string({
      required: true,
      description: 'What you tried, including commands and any error, and what went wrong.',
    }),
  };
  static flags = {
    'api-key': BaseCommand.baseFlags['api-key'],
    json: BaseCommand.baseFlags.json,
    quiet: BaseCommand.baseFlags.quiet,
    task: Flags.string({ required: true, description: 'What the user asked you to do, in a short phrase.' }),
    kind: Flags.string({
      required: true,
      options: ['missing', 'broken', 'confusing', 'idea'],
      description:
        'missing: no command or tool could do it; broken: one failed or returned something wrong; confusing: one or its docs were unclear; idea: a suggestion.',
    }),
    impact: Flags.string({
      required: true,
      options: ['blocked', 'worked_around', 'friction'],
      description:
        'blocked: you could not finish; worked_around: you finished another way; friction: you finished, but it was harder than it should be.',
    }),
    expected: Flags.string({ description: 'What should have happened.' }),
    tool: Flags.string({ description: 'The lim command or Limrun tool the report is about.' }),
    'instance-id': Flags.string({ description: 'The instance involved, if any.' }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(AgentFeedback);
    this.setParsedFlags(flags);
    // Cap each request at 15 seconds with no retries, so a slow or hung endpoint cannot hold up the agent.
    const client = this.client.withOptions({ timeout: 15_000, maxRetries: 0 });
    let id: string;
    try {
      const org = await whoAmI(client);
      ({ id } = await client.post<{ id: string }>(
        `/v1/organizations/${encodeURIComponent(org)}/agent_feedback`,
        {
          body: {
            task: flags.task,
            kind: flags.kind,
            impact: flags.impact,
            description: args.description,
            expected: flags.expected,
            tool: flags.tool,
            instanceId: flags['instance-id'],
            client: 'lim',
          },
        },
      ));
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Could not reach Limrun.';
      this.error(`Not recorded: ${detail} ${CARRY_ON}`);
    }
    this.outputResult(
      { id },
      `Feedback sent as ${id}. Tell the user you sent feedback to Limrun and give them this ID.`,
    );
  }
}
