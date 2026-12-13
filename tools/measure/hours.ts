// Wspólny model godzin otwarcia na 7 dni pomiaru, do którego sprowadzamy Google i OSM.
//
// Przedział należy do dnia, w którym się zaczyna; koniec może przekraczać 24:00
// (np. pub 16:00–02:00 to [960, 1560]), tak jak ludzie zapisują godziny („pt 16–2”).
// Okres dłuższy niż doba dzielimy na pełne dni [0, 1440].

import { addDays, toDayNumber } from '../../src/core/days/calendar.ts';
import type { CivilDate } from '../../src/core/model.ts';

/** Minuty od północy dnia otwarcia; end > start, end może być > 1440. */
export type Interval = readonly [start: number, end: number];

/** Dla każdego z 7 dni lista przedziałów; null = źródło nie ma danych o godzinach. */
export type WeekHours = { days: CivilDate[]; hours: Interval[][] } | null;

export const DAY_MIN = 1440;

export function windowDays(start: CivilDate, count = 7): CivilDate[] {
  return Array.from({ length: count }, (_, i) => addDays(start, i));
}

/** Minuty od północy pierwszego dnia okna dla daty i godziny lokalnej. */
export function absMinutes(windowStart: CivilDate, date: CivilDate, hour: number, minute: number): number {
  return (toDayNumber(date) - toDayNumber(windowStart)) * DAY_MIN + hour * 60 + minute;
}

/**
 * Buduje godziny tygodnia z okresów w minutach bezwzględnych od początku okna.
 * Okresy zaczynające się poza oknem są pomijane.
 */
export function buildWeek(windowStart: CivilDate, periods: ReadonlyArray<readonly [number, number]>, count = 7): WeekHours {
  const days = windowDays(windowStart, count);
  const hours: Interval[][] = days.map(() => []);
  for (const [s, e] of periods) {
    let start = s;
    while (start < e) {
      const day = Math.floor(start / DAY_MIN);
      const dayStart = day * DAY_MIN;
      let end: number;
      if (e - start < DAY_MIN) end = e;
      else end = Math.min(e, dayStart + DAY_MIN);
      if (day >= 0 && day < count) hours[day]!.push([start - dayStart, end - dayStart]);
      start = end;
    }
  }
  return { days, hours: hours.map(mergeIntervals) };
}

/** Sortuje i łączy stykające się lub nachodzące przedziały. */
export function mergeIntervals(list: Interval[]): Interval[] {
  const sorted = [...list].sort((a, b) => a[0] - b[0]);
  const out: Interval[] = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv[0] <= last[1]) out[out.length - 1] = [last[0], Math.max(last[1], iv[1])];
    else out.push(iv);
  }
  return out;
}

function hhmm(min: number): string {
  const m = min === DAY_MIN ? DAY_MIN : min % DAY_MIN;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export const CLOSED = 'zamknięte';
export const NO_DATA = 'brak danych';

/** Zapis jednego dnia do pliku weryfikacji, np. "09:00-13:00, 14:00-18:00", "16:00-02:00", "zamknięte". */
export function formatDay(intervals: Interval[] | undefined): string {
  if (!intervals) return NO_DATA;
  if (intervals.length === 0) return CLOSED;
  return intervals.map(([s, e]) => `${hhmm(s)}-${hhmm(e)}`).join(', ');
}
