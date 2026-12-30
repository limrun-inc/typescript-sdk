// Writes the guides that cover this SDK into dist/docs, so a coding agent finds them in
// node_modules next to the version it uses. docs.limrun.com stays their only source: the
// release reads the pages from there, and no copy is kept in this repository.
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

const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist/docs');

async function fetchPage(page) {
  const url = `${site}/${page}.md`;
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  const type = response.headers.get('content-type') ?? '';
  // A moved page redirects to HTML, which must not ship as a guide.
  if (!response.ok || !type.startsWith('text/markdown')) {
    throw new Error(`${url} answered ${response.status} ${type}, expected Markdown`);
  }
  const text = await response.text();
  const [, title, description, body] =
    text.match(/^---\ntitle: "(.+)"\ndescription: "(.+)"\n(?:.*\n)*?---\n([^]*)$/) ?? [];
  if (!body) throw new Error(`${url} has no title and description`);
  return { page, title, description, body };
}

// Yields code blocks and the text between them. An odd index is a code block.
const splitCode = (markdown) => markdown.split(/(^[ \t]*```\S[^]*?^[ \t]*```[ \t]*$)/m);

/** Keeps only the TypeScript tab of each group of code tabs. A group without one stays whole. */
function keepTypeScriptTab(markdown) {
  const parts = splitCode(markdown);
  // The site labels a tab with the words after the language. A title="..." block is not a tab.
  const label = (code) => code.match(/^[ \t]*```\S+[ \t]+(?!title=)(.+)/)?.[1];
  const isTypeScript = (code) => /^[ \t]*```(ts|tsx|typescript)\b/.test(code) || label(code) === 'TypeScript';

  let result = parts[0];
  for (let i = 1; i < parts.length; ) {
    let end = i;
    if (label(parts[i])) {
      while (end + 2 < parts.length && !parts[end + 1].trim() && label(parts[end + 2])) end += 2;
    }
    const group = parts.slice(i, end + 1);
    const typeScript = group.filter((part, index) => index % 2 === 0 && isTypeScript(part));
    result += (typeScript.length > 0 ? typeScript.join('\n\n') : group.join('')) + parts[end + 1];
    i = end + 2;
  }
  return result;
}

/** Points links between bundled guides at the files, and every other site link at the site. */
function rewriteLinks(markdown, from) {
  const resolve = (link) => {
    const [page, anchor] = link.slice(1).split('#');
    if (!pages.includes(page)) return site + link;
    const file = path.posix.relative(path.posix.dirname(from), `${page}.md`);
    return anchor ? `${file}#${anchor}` : file;
  };
  return splitCode(markdown)
    .map((part, index) =>
      index % 2 ? part : (
        part.replace(/(\]\(|(?:src|href)=")(\/[^)"\s]*)/g, (_, open, link) => open + resolve(link))
      ),
    )
    .join('');
}

const guides = await Promise.all(pages.map(fetchPage));

for (const { page, title, description, body } of guides) {
  const file = path.join(target, `${page}.md`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const guide = rewriteLinks(keepTypeScriptTab(body), page).trim();
  await fs.writeFile(file, `# ${title}\n\n${description}\n\nSource: ${site}/${page}\n\n${guide}\n`);
}

const { version } = JSON.parse(await fs.readFile(path.join(target, '../package.json'), 'utf8'));
await fs.writeFile(
  path.join(target, 'README.md'),
  `# @limrun/api ${version} guides

These files were published with this version of the SDK. Prefer them to what you remember about the API.

- [TypeScript SDK](sdk.md): The client's setup, options, errors, retries and logging.
- [API methods](../api.md): Every method, with its request and response types.
${guides.map(({ page, title, description }) => `- [${title}](${page}.md): ${description}`).join('\n')}

All other pages: ${site}/llms.txt
`,
);

console.log(`Wrote ${guides.length} guides to ${path.relative(process.cwd(), target)}`);
