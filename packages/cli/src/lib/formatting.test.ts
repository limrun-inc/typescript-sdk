import { parseLabels } from './formatting';

test('a label that is not key=value is left out with a warning', () => {
  const warnings: string[] = [];
  const labels = parseLabels(['env=prod', 'env:dev', 'url=a=b', 'empty='], (line) => warnings.push(line));
  expect(labels).toEqual({ env: 'prod', url: 'a=b', empty: '' });
  expect(warnings).toEqual(['Ignored --label "env:dev": use key=value.']);
});
