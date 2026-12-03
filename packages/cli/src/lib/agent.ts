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
  const known = AGENT_ENV.find(([, matches]) => matches(env))?.[0];
  if (known) return known;
  // AI_AGENT comes second, unlike in @vercel/detect-agent: Claude Code puts its version in it, which
  // would split one agent into a name per release. It lands in a User-Agent, so it stays a plain token.
  const declared = env['AI_AGENT']?.trim();
  return declared && /^[a-zA-Z0-9_-]{1,64}$/.test(declared) ? declared.toLowerCase() : undefined;
}

/** The User-Agent for API calls. The agent token lets the API count CLI usage by agent. */
export function cliUserAgent(version: string, env: NodeJS.ProcessEnv = process.env): string {
  const agent = detectAgent(env);
  return agent ? `lim/${version} Agent/${agent}` : `lim/${version}`;
}
