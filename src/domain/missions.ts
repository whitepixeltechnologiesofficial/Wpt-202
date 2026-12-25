// src/domain/missions.ts - maths and shake missions (FR-AL-19 to FR-AL-22).

export type Random = () => number;

export interface MathsProblem {
  question: string;
  answer: number;
}

const between = (random: Random, min: number, max: number): number =>
  min + Math.floor(random() * (max - min + 1));

/** Easy 12 + 7, Medium 23 × 4, Hard 37 × 18 + 25. */
export function makeMathsProblem(level: number, random: Random): MathsProblem {
  const a = between(random, 10, 99);
  if (level <= 1) {
    const b = between(random, 1, 9);
    return { question: `${a} + ${b}`, answer: a + b };
  }
  if (level === 2) {
    const b = between(random, 2, 9);
    return { question: `${a} × ${b}`, answer: a * b };
  }
  const b = between(random, 11, 99);
  const c = between(random, 10, 99);
  return { question: `${a} × ${b} + ${c}`, answer: a * b + c };
}

export interface MathsState {
  problem: MathsProblem;
  solved: number;
  total: number;
  wrongTries: number;
  done: boolean;
}

export function startMaths(level: number, total: number, random: Random): MathsState {
  return { problem: makeMathsProblem(level, random), solved: 0, total, wrongTries: 0, done: false };
}

/** A right answer moves on. After 3 wrong tries a new problem of the same level appears (FR-AL-20). */
export function answerMaths(
  state: MathsState,
  answer: number,
  level: number,
  random: Random,
  maxWrongTries: number,
): MathsState {
  if (state.done) return state;
  if (answer === state.problem.answer) {
    const solved = state.solved + 1;
    const done = solved >= state.total;
    return {
      ...state,
      solved,
      wrongTries: 0,
      done,
      problem: done ? state.problem : makeMathsProblem(level, random),
    };
  }
  const wrongTries = state.wrongTries + 1;
  if (wrongTries < maxWrongTries) return { ...state, wrongTries };
  return { ...state, wrongTries: 0, problem: makeMathsProblem(level, random) };
}

export interface ShakeState {
  count: number;
  lastAt: number;
  /** The phone must calm down before the next shake counts. */
  armed: boolean;
}

export const newShakeState = (): ShakeState => ({ count: 0, lastAt: 0, armed: true });

/** `force` is the size of the acceleration in g (1 = lying still). */
export function feedShake(
  state: ShakeState,
  force: number,
  at: number,
  threshold: number,
  minGapMs: number,
): ShakeState {
  if (force < threshold * 0.8) return state.armed ? state : { ...state, armed: true };
  if (force < threshold || !state.armed || at - state.lastAt < minGapMs) return state;
  return { count: state.count + 1, lastAt: at, armed: false };
}
