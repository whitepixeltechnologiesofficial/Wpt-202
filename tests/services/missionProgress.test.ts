import { recall, remember } from '../../src/ui/mission/progress';

test('a rebuilt mission screen goes on with the same sum', () => {
  let made = 0;
  const start = () => ({ sum: (made += 1) });
  const first = recall('ring 7', 'maths', start);
  expect(recall('ring 7', 'maths', start)).toBe(first);
  remember('ring 7', 'maths', { sum: 50 });
  expect(recall('ring 7', 'maths', start)).toEqual({ sum: 50 });
});

test('the next alarm starts fresh, and so does a protected change', () => {
  const old = recall('ring 7', 'shakes', () => ({ count: 12 }));
  expect(recall('ring 8', 'shakes', () => ({ count: 0 }))).not.toBe(old);
  expect(recall(null, 'maths', () => 1)).toBe(1);
  expect(recall(null, 'maths', () => 2)).toBe(2);
});
