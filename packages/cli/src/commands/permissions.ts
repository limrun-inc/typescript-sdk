import { Args } from '@oclif/core';
import { BaseCommand } from '../base-command';
import { describe, resources, validate } from '../lib/permissions';

const flags = { json: BaseCommand.baseFlags.json };
abstract class ReferenceCommand extends BaseCommand {
  static baseFlags = flags as unknown as typeof BaseCommand.baseFlags;
}
class List extends ReferenceCommand {
  static flags = flags;
  static summary = 'List all permission resources, actions and credential restrictions offline';
  static description =
    'Use resource:target:action. An asterisk in the target means all. Workload bindings require an explicit resource. Run lim permissions describe <resource> for examples.';
  async run() {
    const { flags } = await this.parse(List);
    this.setParsedFlags(flags);
    if (flags.json) return this.outputJson(resources);
    this.output(List.description);
    this.outputTable(
      ['Resource', 'Actions', 'Workload identity', 'API key'],
      resources.map((r) => [
        r.resource,
        r.actions.join(', '),
        r.workloadIdentityActions.length ? 'yes' : 'no',
        !r.apiKeyActions.length ? 'no'
        : r.apiKeyActions.length === r.actions.length ? 'yes'
        : 'except ' + r.actions.filter((a) => !r.apiKeyActions.includes(a)).join(', '),
      ]),
    );
  }
}
class Describe extends ReferenceCommand {
  static flags = flags;
  static summary = 'Show targets and example grants for a permission resource';
  static args = {
    resource: Args.string({ required: true, description: 'A resource from lim permissions list' }),
  };
  async run() {
    const { flags, args } = await this.parse(Describe);
    this.setParsedFlags(flags);
    const r = describe(args.resource);
    this.outputResult(
      r,
      [
        r.resource,
        r.description,
        'Actions: ' + r.actions.join(', '),
        'Targets: ' + r.targets.join(', '),
        r.nameActions.length ? 'Name and folder actions: ' + r.nameActions.join(', ') : '',
        'Workload identity: ' + (r.workloadIdentityActions.join(', ') || 'unavailable'),
        'API key: ' + (r.apiKeyActions.join(', ') || 'unavailable'),
        'Examples: ' + r.examples.join(', '),
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }
}
class Validate extends ReferenceCommand {
  static flags = flags;
  static summary = 'Check permission syntax and credential compatibility offline';
  static description =
    'The server checks your authority and evaluates claim expressions. Quote wildcards in your shell.';
  static examples = ["lim permissions validate 'proxy:*:connect' --json"];
  static args = { permission: Args.string({ required: true }) };
  async run() {
    const { flags, args } = await this.parse(Validate);
    this.setParsedFlags(flags);
    const result = validate(args.permission);
    this.outputResult(
      result,
      `${result.permission}\nWorkload identity: ${result.workloadIdentity}\nAPI key: ${result.apiKey}\nAccess token: ${result.accessToken}`,
    );
  }
}
export const COMMANDS = {
  'permissions:list': List,
  'permissions:describe': Describe,
  'permissions:validate': Validate,
};
