import { tapCoordinateArgs } from './tap-coordinate-args';

const parse = (input: string) => {
  const { x } = tapCoordinateArgs('screen points', 'lim ios ax tap --ax-label');
  return x.parse(input, {} as never, x as never);
};

test('only a name in place of a coordinate points at tapping by name', async () => {
  await expect(parse('Add')).rejects.toThrow('run `lim ios ax tap --ax-label "Add"`');
  // Pasted into a shell, the label must stay as it was typed.
  await expect(parse('Pay $5')).rejects.toThrow('--ax-label "Pay \\$5"`');
  await expect(parse('12.5')).rejects.toThrow(/^Expected an integer but received: 12\.5$/);
  await expect(parse('100,200')).rejects.toThrow(/^Expected an integer but received: 100,200$/);
  await expect(parse('-5')).resolves.toBe(-5);
});
