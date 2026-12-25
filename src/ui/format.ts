// Turns numbers into the words shown on screen. All words come from src/text/en.ts.
import { t } from '../text';
import type { TextKey } from '../text/t';

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export function clockText(value: number | string): string {
  const date = typeof value === 'number' ? new Date(value) : null;
  const hour = date ? date.getHours() : Number((value as string).slice(0, 2));
  const minute = date ? date.getMinutes() : Number((value as string).slice(3, 5));
  return t('common.timeOfDay', {
    hour: hour % 12 || 12,
    minute: String(minute).padStart(2, '0'),
    half: t(hour < 12 ? 'common.am' : 'common.pm'),
  });
}

/** 465 -> "7 h 45 m", 480 -> "8 h", 20 -> "20 m" */
export function durationText(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  if (hours === 0) return t('common.minutesOnly', { minutes: safe });
  if (safe % 60 === 0) return t('common.hoursOnly', { hours });
  return t('common.hoursMinutes', { hours, minutes: safe % 60 });
}

export function timerText(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

export const weekdayShort = (day: number): string => t(`common.day.${WEEKDAYS[day] ?? 'sun'}` as TextKey);
export const weekdayLong = (day: number): string => t(`common.dayLong.${WEEKDAYS[day] ?? 'sun'}` as TextKey);
const monthName = (month: number): string => t(`common.month.m${month}` as TextKey);

/** "2026-12-26" -> "Today", "Yesterday" or "Sat, 26 December" */
export function dayText(day: string, now: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d);
  const base = new Date(now);
  const diff = Math.round((new Date(base.getFullYear(), base.getMonth(), base.getDate()).getTime() - date.getTime()) / 86_400_000);
  if (diff === 0) return t('common.today');
  if (diff === 1) return t('common.yesterday');
  return t('common.dateShort', { weekday: weekdayShort(date.getDay()), day: d, month: monthName(m) });
}

export function monthText(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return t('common.monthYear', { month: monthName(m), year: y });
}

export function repeatText(days: readonly number[]): string {
  const sorted = [...days].sort();
  if (sorted.length === 0) return t('alarmList.repeatOnce');
  if (sorted.length === 7) return t('alarmList.repeatEveryDay');
  const key = sorted.join('');
  if (key === '12345') return t('alarmList.weekdays');
  if (key === '06') return t('alarmList.weekends');
  return [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d)).map(weekdayShort).join(', ');
}
