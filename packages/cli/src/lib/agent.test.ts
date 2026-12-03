import { cliUserAgent, detectAgent } from './agent';

describe('detectAgent', () => {
  it('prefers a valid AI_AGENT and ignores one that is not a plain token', () => {
    expect(detectAgent({ AI_AGENT: 'MyAgent', CLAUDECODE: '1' })).toBe('myagent');
    expect(detectAgent({ AI_AGENT: 'evil/1.0 (x)', CLAUDECODE: '1' })).toBe('claude-code');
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
