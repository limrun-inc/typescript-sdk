import { describeAxResult } from './ax-result';

test('describes an element by its label on macOS and its Name on Windows', () => {
  expect(describeAxResult('Focused', { element: { type: 'TextField', AXLabel: 'Email' } })).toBe(
    'Focused "Email"',
  );
  expect(describeAxResult('Focused', { element: { ControlType: 'Edit', Name: 'Email' } })).toBe(
    'Focused "Email"',
  );
  expect(describeAxResult('Pressed', { element: { ControlType: 'Button' } })).toBe('Pressed the Button');
});
