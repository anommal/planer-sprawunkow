// Arytmetyka dat kalendarzowych bez stref czasowych i bez zegara systemowego.
// Daty to napisy RRRR-MM-DD; obliczenia idą przez Date.UTC, które jest czystą funkcją argumentów.

import type { CivilDate } from '../model.ts';

const DAY_MS = 86_400_000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Liczba dni od 1970-01-01. Rzuca błąd dla niepoprawnej daty, np. 2026-02-30. */
export function toDayNumber(date: CivilDate): number {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`Niepoprawny format daty: ${date}`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  if (fromDayNumber(ms / DAY_MS) !== date) throw new Error(`Nieistniejąca data: ${date}`);
  return ms / DAY_MS;
}

export function fromDayNumber(n: number): CivilDate {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function makeDate(year: number, month: number, day: number): CivilDate {
  return fromDayNumber(Date.UTC(year, month - 1, day) / DAY_MS);
}

export function addDays(date: CivilDate, days: number): CivilDate {
  return fromDayNumber(toDayNumber(date) + days);
}

/** Dzień tygodnia: 0 = niedziela, 6 = sobota. */
export function weekday(date: CivilDate): number {
  // 1970-01-01 był czwartkiem (4).
  return (((toDayNumber(date) + 4) % 7) + 7) % 7;
}

export function yearOf(date: CivilDate): number {
  return Number(date.slice(0, 4));
}

/** Ostatnia niedziela miesiąca (month 1–12). */
export function lastSundayOfMonth(year: number, month: number): CivilDate {
  const lastDay = makeDate(year, month + 1, 0);
  return addDays(lastDay, -weekday(lastDay));
}

/** Niedziela wielkanocna w kalendarzu gregoriańskim (algorytm anonimowy, Meeus/Jones/Butcher). */
export function easterSunday(year: number): CivilDate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return makeDate(year, month, day);
}
