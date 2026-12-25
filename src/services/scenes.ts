// The garden and sky are worked out from the stored sessions; there is no separate picture to save.
import { isOn } from '../../config/rules';
import type { DatabaseAdapter } from '../data/db/adapter';
import { finishedFocus, finishedNights } from '../data/repos/sessions';
import type { FocusRow, NightRow } from '../data/repos/sessions';
import { getStarsTotal } from '../data/repos/state';
import { milestonesReached } from '../domain/milestones';
import { addDays } from '../domain/timeBridge';
import { today } from './context';
import { milestoneRules } from './ruleSets';
import type { AlbumMonth, ConstellationName, SceneData } from './types';

/** A steady number from an id, so every night's star keeps its place in the sky. */
function seedOf(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i += 1) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return hash >>> 0;
}

const NAMES: ConstellationName[] = ['sprout', 'lantern', 'great'];

function toScene(focus: FocusRow[], nights: NightRow[], constellations: ConstellationName[]): SceneData {
  return {
    flowers: focus.map((f) => ({ seed: f.seed, plannedMin: isOn('SW-07') ? f.plannedMin : 25, bud: f.result === 'bud' })),
    stars: nights
      .filter((n) => n.countedForStar && n.star !== 'none')
      .map((n) => ({ seed: seedOf(n.id), faint: n.star === 'faint' })),
    constellations,
  };
}

async function unlocked(db: DatabaseAdapter): Promise<ConstellationName[]> {
  if (!isOn('SW-09')) return [];
  return NAMES.slice(0, milestonesReached(await getStarsTotal(db), milestoneRules).length);
}

/** This calendar month, or the last 30 days if seasons are switched off (FR-GA-09, FR-GA-10). */
export async function sceneFor(db: DatabaseAdapter, month: string): Promise<SceneData> {
  const from = isOn('SW-08') ? `${month}-01` : addDays(today(), -29);
  const inScope = (day: string | null | undefined) => !isOn('SW-08') || (day ?? '').startsWith(month);
  const focus = (await finishedFocus(db, from)).filter((f) => inScope(f.endAt));
  const nights = (await finishedNights(db, from)).filter((n) => inScope(n.sleepDay));
  return toScene(focus, nights, await unlocked(db));
}

/** S-51: past months, newest first. */
export async function album(db: DatabaseAdapter): Promise<AlbumMonth[]> {
  const focus = await finishedFocus(db);
  const nights = await finishedNights(db);
  const current = today().slice(0, 7);
  const months = new Set([...focus.map((f) => (f.endAt ?? '').slice(0, 7)), ...nights.map((n) => (n.sleepDay ?? '').slice(0, 7))]);
  let stars = 0;
  return [...months]
    .filter((month) => month !== '')
    .sort()
    .map((month) => {
      const f = focus.filter((x) => x.endAt?.startsWith(month));
      const n = nights.filter((x) => x.sleepDay?.startsWith(month));
      stars += n.filter((x) => x.countedForStar && x.star === 'star').length;
      const reached = isOn('SW-09') ? NAMES.slice(0, milestonesReached(stars, milestoneRules).length) : [];
      return {
        ...toScene(f, n, reached),
        month,
        bloomCount: f.filter((x) => x.result === 'bloom').length,
        starCount: n.filter((x) => x.countedForStar && x.star === 'star').length,
      };
    })
    .filter((m) => m.month !== current)
    .reverse();
}
