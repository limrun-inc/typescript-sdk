import { readActions } from './perform-actions';

test('text, key and url stay as they are written, and other fields become numbers and booleans', async () => {
  const actions = await readActions({
    action: [
      'type=typeText,text=007123,pressEnter=true',
      'type=typeText,text=[1]',
      'type=typeText,text="a\\, b"',
      'type=pressKey,key=5',
      'type=tap,x=100,y=2.5',
    ],
  });
  expect(actions).toEqual([
    { type: 'typeText', text: '007123', pressEnter: true },
    { type: 'typeText', text: '[1]' },
    { type: 'typeText', text: 'a, b' },
    { type: 'pressKey', key: '5' },
    { type: 'tap', x: 100, y: 2.5 },
  ]);
});
