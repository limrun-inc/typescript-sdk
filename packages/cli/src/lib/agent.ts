// Names the AI coding agent running the CLI, so usage can be split by agent the way the MCP server
// splits it by client. The table follows @vercel/detect-agent, which the Vercel CLI, Next.js,
// Turborepo and the Supabase CLI share, plus gh's Amp check: Amp also sets CLAUDECODE, so it goes
// first.
const AGENT_ENV: ReadonlyArray<[agent: string, matches: (env: NodeJS.ProcessEnv) => boolean]> = [
  ['cursor', (env) => Boolean(env['CURSOR_TRACE_ID'])],
  ['cursor-cli', (env) => Boolean(env['CURSOR_AGENT']) || env['CURSOR_EXTENSION_HOST_ROLE'] === 'agent-exec'],
  ['gemini', (env) => Boolean(env['GEMINI_CLI'])],
  ['codex', (env) => Boolean(env['CODEX_SANDBOX'] || env['CODEX_CI'] || env['CODEX_THREAD_ID'])],
  ['antigravity', (env) => Boolean(env['ANTIGRAVITY_AGENT'])],
  ['augment', (env) => Boolean(env['AUGMENT_AGENT'])],
  ['opencode', (env) => Boolean(env['OPENCODE'] || env['OPENCODE_CLIENT'])],
  ['amp', (env) => env['AGENT'] === 'amp'],
  ['claude-code', (env) => Boolean(env['CLAUDECODE'] || env['CLAUDE_CODE'])],
  ['replit', (env) => Boolean(env['REPL_ID'])],
  ['copilot', (env) => Boolean(env['COPILOT_CLI'] || env['COPILOT_MODEL'] || env['COPILOT_GITHUB_TOKEN'])],
];

/** The agent's name, or undefined when a person or a script runs the CLI. */
export function detectAgent(env: NodeJS.ProcessEnv = process.env): string | undefined {
  // AI_AGENT names the agent outright. Claude Code appends its version
  // (`claude-code_2-1-334_agent`), which is dropped to keep one name across releases. It lands in
  // a User-Agent, so it must be a plain token.
  const declared = (env['AI_AGENT'] ?? '').trim().replace(/_\d[\d-]*_agent$/, '');
  if (/^[a-zA-Z0-9_-]{1,64}$/.test(declared)) return declared.toLowerCase();
  return AGENT_ENV.find(([, matches]) => matches(env))?.[0];
}

/** The User-Agent for API calls. The agent token lets the API count CLI usage by agent. */
export function cliUserAgent(version: string, env: NodeJS.ProcessEnv = process.env): string {
  const agent = detectAgent(env);
  return agent ? `lim/${version} Agent/${agent}` : `lim/${version}`;
}
