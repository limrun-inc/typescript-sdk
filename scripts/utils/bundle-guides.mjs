// Fills dist/docs with guides to this SDK, so a coding agent finds them in node_modules.
// docs.limrun.com stays the only source of its pages: a release reads them as they are that
// day, and no copy is kept in this repository. Run it after scripts/build, which would
// otherwise add the folder to the package's export map.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const site = 'https://docs.limrun.com';
const pages = [
  'reference/sdk',
  'reference/instances',
  'ios/run-simulator',
  'ios/automate-apps',
  'ios/build-with-xcode',
  'android/run-emulator',
  'android/build-with-gradle',
  'macos/run-vm',
  'macos/automate-apps',
  'windows/run-vm',
  'chrome/run-browser',
  'platform/asset-storage',
  'platform/embed-simulator',
];

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const target = path.join(root, 'dist/docs');

async function fetchPage(page) {
  const url = `${site}/${page}.md`;
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30_000) }).catch(
    (cause) => {
      throw new Error(`Could not read ${url}`, { cause });
    },
  );
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok || !type.startsWith('text/markdown')) {
    throw new Error(`${url} answered ${response.status} ${type}, expected Markdown`);
  }
  const text = await response.text();
  const [, title, description, body] =
    text.match(/^---\ntitle: "(.+)"\ndescription: "(.+)"\n(?:.*\n)*?---\n([^]*)$/) ?? [];
  if (!body) throw new Error(`${url} has no title and description`);
  return { page, title, description, body };
}

/** Keeps only the TypeScript tab of each group of code tabs. A group without one stays whole. */
function keepTypeScriptTab(markdown) {
  // The site labels a tab with the words after the language. A title="..." block is not a tab.
  const tabs = /(?:^[ \t]*```\S+[ \t]+(?!title=)\S[^]*?^[ \t]*```[ \t]*$\s*)+/gm;
  return markdown.replace(tabs, (group) => {
    const blocks = group.match(/^[ \t]*```\S[^]*?^[ \t]*```[ \t]*$\s*/gm);
    const kept = blocks.filter((block) =>
      /^\s*```(?:(?:tsx?|typescript)\b|\S+[ \t]+TypeScript\n)/.test(block),
    );
    return kept.length > 0 ? kept.join('') : group;
  });
}

/** Points links between bundled guides at the files, and every other site link at the site. */
function rewriteLinks(markdown, from) {
  return markdown.replace(/(\]\(|<img src=")\/([^)"#\s]*)/g, (_, open, page) => {
    if (!pages.includes(page)) return `${open}${site}/${page}`;
    return open + path.posix.relative(path.posix.dirname(from), `${page}.md`);
  });
}

const guides = await Promise.all(pages.map(fetchPage));

await fs.cp(path.join(root, 'docs'), target, { recursive: true });
await fs.copyFile(path.join(root, 'api.md'), path.join(root, 'dist/api.md'));

for (const { page, title, description, body } of guides) {
  const file = path.join(target, `${page}.md`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const guide = rewriteLinks(keepTypeScriptTab(body), page).trim();
  await fs.writeFile(
    file,
    `# ${title}

${description}

Examples here are the TypeScript ones. For the CLI and other languages, see ${site}/${page}.

${guide}
`,
  );
}

const { version } = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
await fs.writeFile(
  path.join(target, 'README.md'),
  `# @limrun/api ${version} guides

These are the SDK's docs as they were when this version was released. Prefer them to what you remember
about the API. Where a guide and the package's types disagree, the types are right.

- [TypeScript SDK](sdk.md): The client's setup, options, errors, retries and logging.
- [API methods](../api.md): Every method, with its request and response types.
${guides.map(({ page, title, description }) => `- [${title}](${page}.md): ${description}`).join('\n')}

All other pages: ${site}/llms.txt
`,
);

console.log(`Wrote ${guides.length} guides to dist/docs`);
