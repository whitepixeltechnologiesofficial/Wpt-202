import fs from 'node:fs';
import path from 'node:path';

/**
 * The phone code cannot run in these tests, so this checks the next best thing: every function the
 * app calls exists in the Kotlin or Swift module with the same name and the same number of values.
 */
const root = path.resolve(__dirname, '../..');
const platform = fs.readFileSync(path.join(root, 'src/native/platform.ts'), 'utf8');

function read(folder: string, extension: string): string {
  return fs
    .readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith(extension))
    .map((file) => fs.readFileSync(path.join(folder, file), 'utf8'))
    .join('\n');
}

function wanted(name: string): Map<string, number> {
  const body = platform.split(`interface ${name} {`)[1]?.split('\n}')[0] ?? '';
  const found = new Map<string, number>();
  for (const match of body.matchAll(/^ {2}(\w+)\((.*)\): /gm)) {
    const values = (match[2] ?? '').replace(/<[^>]*>/g, '');
    found.set(match[1] ?? '', values.trim() === '' ? 0 : values.split(',').length);
  }
  return found;
}

const count = (values: string): number => {
  const plain = values.replace(/<[^>]*>/g, '').replace(/\[[^\]]*\]/g, 'list').trim();
  return plain === '' ? 0 : plain.split(',').length;
};

function kotlin(source: string): Map<string, number> {
  const found = new Map<string, number>();
  for (const match of source.matchAll(/Function\("(\w+)"\) \{ (.*?)->/g)) found.set(match[1] ?? '', count(match[2] ?? ''));
  return found;
}
function swift(source: string): Map<string, number> {
  const found = new Map<string, number>();
  for (const match of source.matchAll(/Function\("(\w+)"\) \{ (?:\[weak self\] )?\((.*?)\)/g)) found.set(match[1] ?? '', count(match[2] ?? ''));
  return found;
}

const cases: [string, Map<string, number>][] = [
  ['AlarmEngineModule', kotlin(read(path.join(root, 'modules/alarm-engine/android/src/main/java'), 'Module.kt'))],
  ['SessionMonitorModule', kotlin(read(path.join(root, 'modules/session-monitor/android/src/main/java'), 'Module.kt'))],
  ['AlarmKitModule', swift(read(path.join(root, 'modules/alarmkit-bridge/ios'), 'Module.swift'))],
  ['LifecycleModule', swift(read(path.join(root, 'modules/lifecycle-state/ios'), 'Module.swift'))],
];

test.each(cases)('%s: the phone code has everything the app calls', (name, native) => {
  const functions = wanted(name);
  expect(functions.size).toBeGreaterThan(1);
  for (const [fn, values] of functions) expect([fn, native.get(fn)]).toEqual([fn, values]);
});

test('every alarm sound exists for Android and iPhone', () => {
  const sounds = [...fs.readFileSync(path.join(root, 'src/native/sounds.ts'), 'utf8').matchAll(/sounds\/(\w+)\.wav/g)].map((m) => m[1]);
  expect(sounds).toHaveLength(6);
  for (const sound of sounds) {
    expect(fs.existsSync(path.join(root, `modules/alarm-engine/android/src/main/res/raw/${sound}.wav`))).toBe(true);
    expect(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).toContain(`${sound}.wav`);
  }
});
