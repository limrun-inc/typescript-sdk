import type { Provider, Binding } from './api';
import { issuers, type Kind } from './presets';

export function detect(p: Provider, b: Binding): Kind {
  for (const [kind, url] of Object.entries(issuers)) if (url === p.issuer) return kind as Kind;
  if (/^https:\/\/[^/]+\.tokens\.sts\.[a-z-]+\.api\.aws$/.test(p.issuer)) return 'aws';
  if (
    p.jwksUrl.endsWith('/openid/v1/jwks') ||
    /system:serviceaccount:|kubernetes\.io/.test(p.condition + b.condition)
  )
    return 'kubernetes';
  return 'oidc';
}

export function instructions(kind: Kind, audience: string, binding: { id: string }, repo?: string) {
  if (!/^binding_[a-z0-9_]+$/.test(binding.id)) throw new Error('Expected a binding ID.');
  const shell = `unset LIM_API_KEY
export LIMRUN_WORKLOAD_IDENTITY_BINDING_ID='${binding.id}'`;
  const encoded = encodeURIComponent(audience);
  switch (kind) {
    case 'github': {
      // GitHub evaluates expressions even inside quoted YAML values.
      const literal = JSON.stringify(audience).replace(/\$\{\{/g, () => "${{ '$' }}{{");
      const audienceEnv =
        audience === 'limrun' ? '' : `\n      LIMRUN_WORKLOAD_IDENTITY_AUDIENCE: ${literal}`;
      return {
        guide: '/github-actions',
        step: [
          'Set LIMRUN_BINDING_ID in the trusted repository using one of these options.',
          '',
          repo ? '1. Run this GitHub CLI command.' : '1. Run this GitHub CLI command from the repository.',
          `   gh variable set LIMRUN_BINDING_ID${repo ? ' --repo github.com/' + repo : ''} --body ${
            binding.id
          }`,
          '',
          '2. On GitHub, open Settings → Secrets and variables → Actions → Variables.',
          `   Choose New repository variable, enter LIMRUN_BINDING_ID with value ${binding.id}, and click Add variable. If it exists, edit it instead.`,
          '',
          'Copy the permissions and env entries into your job, or save this workflow as .github/workflows/limrun.yml on the default branch. In Actions, run “Check Limrun” on a branch the binding allows.',
        ].join('\n'),
        code: `name: Check Limrun
on: workflow_dispatch
jobs:
  check:
    runs-on: ubuntu-latest
    permissions:
      id-token: write
    env:
      LIMRUN_WORKLOAD_IDENTITY_BINDING_ID: \${{ vars.LIMRUN_BINDING_ID }}${audienceEnv}
    steps:
      - run: npm install --global lim
      - run: env -u LIM_API_KEY lim whoami`,
      };
    }
    case 'gitlab':
      return {
        guide: '/gitlab',
        step: 'Add this job to .gitlab-ci.yml in the trusted project. Run the pipeline on a branch allowed by the binding. GitLab supplies an ID token for the job.',
        code: `check-limrun:
  image: node:22
  id_tokens:
    LIMRUN_WORKLOAD_IDENTITY_TOKEN:
      aud: ${JSON.stringify(audience)}
  variables:
    LIMRUN_WORKLOAD_IDENTITY_BINDING_ID: ${binding.id}
  script:
    - unset LIM_API_KEY
    - npm install --global lim
    - lim whoami`,
      };
    case 'gcp':
      return {
        guide: '/google-cloud',
        step: 'Attach the trusted service account to your Google Cloud workload. Run this check inside the workload with curl and the Limrun CLI installed.',
        code: `${shell}
token=$(curl -fsS -H "Metadata-Flavor: Google" \\
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${encoded}&format=full") &&
  LIMRUN_WORKLOAD_IDENTITY_TOKEN="$token" lim whoami`,
      };
    case 'aws':
      return {
        guide: '/aws',
        step: 'Enable outbound identity federation in AWS IAM and allow the trusted role to call sts:GetWebIdentityToken. Set AWS_REGION and run this check as that role with the AWS and Limrun CLIs installed.',
        code: `${shell}
token=$(aws sts get-web-identity-token \\
  --region "$AWS_REGION" \\
  --endpoint-url "https://sts.$AWS_REGION.amazonaws.com" \\
  --audience '${audience.replace(/'/g, "'\\''")}' \\
  --signing-algorithm RS256 \\
  --query WebIdentityToken --output text) &&
  LIMRUN_WORKLOAD_IDENTITY_TOKEN="$token" lim whoami`,
      };
    case 'e2b':
      return {
        guide: '/e2b',
        step: 'Create the sandbox with this E2B SDK configuration. The proxy adds the identity token only to Limrun token requests. In the sandbox, run env -u LIM_API_KEY lim whoami with the Limrun CLI installed.',
        code: `import { Sandbox, Secret } from "e2b";

const sandbox = await Sandbox.create({
  iam: {
    tokens: {
      limrun: Secret.iamToken({
        audience: ${JSON.stringify(audience)},
        tokenType: "JWT-SVID",
      }),
    },
  },
  network: {
    rules: {
      "sts.limrun.com": [{
        transform: ({ iam }) => ({
          headers: { "X-Limrun-Subject-Token": iam.tokens.limrun },
        }),
      }],
    },
  },
  envs: {
    LIMRUN_WORKLOAD_IDENTITY_TOKEN_INJECTED: "true",
    LIMRUN_WORKLOAD_IDENTITY_BINDING_ID: "${binding.id}",
    NODE_EXTRA_CA_CERTS: "/etc/ssl/certs/ca-certificates.crt",
  },
});`,
      };
    case 'kubernetes':
      return {
        guide: '/kubernetes',
        step: 'Set the pod’s serviceAccountName to the trusted service account. Merge these fields into the pod spec and replace client with your container name. In that container, run env -u LIM_API_KEY lim whoami.',
        code: `volumes:
  - name: limrun-token
    projected:
      sources:
        - serviceAccountToken:
            audience: ${JSON.stringify(audience)}
            path: token
containers:
  - name: client
    volumeMounts:
      - name: limrun-token
        mountPath: /var/run/secrets/limrun
        readOnly: true
    env:
      - name: LIMRUN_WORKLOAD_IDENTITY_BINDING_ID
        value: "${binding.id}"
      - name: LIMRUN_WORKLOAD_IDENTITY_TOKEN_FILE
        value: /var/run/secrets/limrun/token`,
      };
  }

  return {
    guide: '',
    step: 'Configure your issuer to write a fresh OIDC token with the specified audience to a file the workload can read. Replace the file path below and run the commands with the Limrun CLI in the workload.',
    code: `${shell}
export LIMRUN_WORKLOAD_IDENTITY_TOKEN_FILE='/path/to/identity.jwt'
lim whoami`,
  };
}
