// Shared helpers for the services: database, phone features, times and ids.
import { getDatabase } from '../data/db';
import type { DatabaseAdapter } from '../data/db/adapter';
import { loadPorts } from '../native';
import type { NativePorts } from '../native';
import { toIsoWithOffset } from '../domain/time';
import { clock, offsetMinutesAt } from './clock';

export interface Context {
  db: DatabaseAdapter;
  ports: NativePorts;
}

export async function context(): Promise<Context> {
  const [db, ports] = await Promise.all([getDatabase(), loadPorts()]);
  return { db, ports };
}

export const iso = (at: number): string => toIsoWithOffset(Math.round(at), offsetMinutesAt(at));
export const ms = (value: string): number => Date.parse(value);
export const dayOf = (at: number): string => iso(at).slice(0, 10);
export const today = (): string => dayOf(clock.now());

let counter = 0;
export function newId(prefix: string): string {
  counter += 1;
  return `${prefix}-${clock.now().toString(36)}-${counter.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** A positive whole number that fits the flower generator. */
export const newSeed = (): number => 1 + Math.floor(Math.random() * 2_000_000_000);

export function timeToMinutes(time: string): number {
  const [hour, minute] = time.split(':');
  return Number(hour) * 60 + Number(minute);
}

export function minutesToTime(minutes: number): string {
  const safe = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}
