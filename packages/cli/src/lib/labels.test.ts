import { labelsAndReuse } from './labels';

function read(flags: { label?: string[]; name?: string; 'reuse-if-exists'?: boolean }) {
  const warnings: string[] = [];
  const result = labelsAndReuse({ 'reuse-if-exists': false, ...flags }, (line) => warnings.push(line));
  return { ...result, warnings };
}

test('a label that is not key=value is left out with a warning', () => {
  const { labels, warnings } = read({ label: ['env=prod', 'env:dev', 'url=a=b', 'empty='] });
  expect(labels).toEqual({ env: 'prod', url: 'a=b', empty: '' });
  expect(warnings).toEqual(['Ignored --label "env:dev": use key=value.']);
});

test('an ignored label stops reuse, because the other labels can match another instance', () => {
  const { labels, reuseIfExists, warnings } = read({
    label: ['env=dev', 'owner:me'],
    'reuse-if-exists': true,
  });
  expect(labels).toEqual({ env: 'dev' });
  expect(reuseIfExists).toBeUndefined();
  expect(warnings).toContain('Creating a new instance: --reuse-if-exists needs every --label to be valid.');
});

test('valid labels, or a name, still reuse an instance', () => {
  expect(read({ label: ['env=dev'], 'reuse-if-exists': true }).reuseIfExists).toBe(true);
  expect(read({ label: ['owner:me'], name: 'team/preview', 'reuse-if-exists': true }).reuseIfExists).toBe(
    true,
  );
});
