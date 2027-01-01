/** The SDK calls this for each exchange, including renewals during a long build. */
export async function githubActionsToken(): Promise<string> {
  const endpoint = process.env['ACTIONS_ID_TOKEN_REQUEST_URL'];
  const bearer = process.env['ACTIONS_ID_TOKEN_REQUEST_TOKEN'];
  if (!endpoint || !bearer) {
    throw new Error('GitHub Actions OIDC is unavailable. Add `id-token: write` to the job’s permissions.');
  }

  const url = URL.canParse(endpoint) ? new URL(endpoint) : undefined;
  if (!url || url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('GitHub Actions provided an invalid OIDC request URL.');
  }
  url.searchParams.set('audience', process.env['LIMRUN_WORKLOAD_IDENTITY_AUDIENCE']?.trim() || 'limrun');
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${bearer}` },
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`GitHub Actions OIDC token request returned HTTP ${response.status}`);
  // A parse error can quote part of the token in CI logs.
  const body = (await response.json().catch(() => null)) as { value?: unknown } | null;
  if (typeof body?.value !== 'string' || !body.value.trim()) {
    throw new Error('GitHub Actions OIDC response did not contain an identity token.');
  }
  return body.value;
}
