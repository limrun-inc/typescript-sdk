import { parseLabels } from './formatting';

test('a label without a key and value is refused instead of dropped', () => {
  expect(parseLabels(['env=prod', 'url=a=b', 'empty='])).toEqual({ env: 'prod', url: 'a=b', empty: '' });
  expect(() => parseLabels(['env:prod'])).toThrow('Invalid --label "env:prod": use key=value.');
});
