import { cliUserAgent, detectAgent } from './agent';

describe('detectAgent', () => {
  it('keeps one name per agent across releases that put their version in AI_AGENT', () => {
    expect(detectAgent({ AI_AGENT: 'claude-code_2-1-334_agent' })).toBe('claude-code');
    expect(detectAgent({ AI_AGENT: 'github_copilot_vscode_agent' })).toBe('github_copilot_vscode_agent');
  });

  it('prefers AI_AGENT and ignores one that is not a plain token', () => {
    expect(detectAgent({ AI_AGENT: 'MyAgent', CURSOR_TRACE_ID: 't' })).toBe('myagent');
    expect(detectAgent({ AI_AGENT: 'evil/1.0 (x)' })).toBeUndefined();
  });

  it('names Amp even though Amp also sets CLAUDECODE', () => {
    expect(detectAgent({ AGENT: 'amp', CLAUDECODE: '1' })).toBe('amp');
  });

  it('returns undefined when no agent is running the CLI', () => {
    expect(detectAgent({ CI: 'true', TERM_PROGRAM: 'iTerm.app' })).toBeUndefined();
  });

  it('appends the agent to the API User-Agent', () => {
    expect(cliUserAgent('0.70.0', { CODEX_THREAD_ID: 't' })).toBe('lim/0.70.0 Agent/codex');
    expect(cliUserAgent('0.70.0', {})).toBe('lim/0.70.0');
  });
});
