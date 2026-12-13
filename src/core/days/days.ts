// Typ dnia (PRD 3, 6.3, US-02): święta, niedziele handlowe i niehandlowe, dni wolne użytkownika.

import type { CivilDate, DayType } from '../model.ts';
import type { DayRules } from './rules.ts';
import { addDays, easterSunday, lastSundayOfMonth, makeDate, toDayNumber, weekday, yearOf } from './calendar.ts';

export interface Holiday {
  date: CivilDate;
  name: string;
}

/** Święta ustawowe w danym roku, posortowane po dacie. */
export function holidaysOf(year: number, rules: DayRules): Holiday[] {
  const easter = easterSunday(year);
  const fixed = rules.holidays.fixed
    .filter((h) => (h.fromYear ?? -Infinity) <= year && year <= (h.toYear ?? Infinity))
    .map((h) => ({ date: `${year}-${h.date}`, name: h.name }));
  const movable = rules.holidays.movable.map((h) => ({ date: addDays(easter, h.daysAfterEaster), name: h.name }));
  return [...fixed, ...movable].sort((a, b) => a.date.localeCompare(b.date));
}

/** Niedziele handlowe w danym roku według reguł z pliku, posortowane, bez powtórzeń. */
export function tradingSundays(year: number, rules: DayRules): CivilDate[] {
  const dates = new Set<CivilDate>();
  for (const rule of rules.tradingSundays.rules) {
    switch (rule.kind) {
      case 'lastSundayOfMonth':
        for (const month of rule.months) dates.add(lastSundayOfMonth(year, month));
        break;
      case 'sundayBeforeEaster':
        dates.add(addDays(easterSunday(year), -7));
        break;
      case 'sundaysBeforeChristmas': {
        // Niedziele ściśle przed 25 grudnia.
        const christmasEve = makeDate(year, 12, 24);
        const lastSunday = addDays(christmasEve, -weekday(christmasEve));
        for (let i = 0; i < rule.count; i++) dates.add(addDays(lastSunday, -7 * i));
        break;
      }
    }
  }
  return [...dates].sort();
}

export interface TradingSundayMismatch {
  year: string;
  missing: CivilDate[];
  unexpected: CivilDate[];
}

/** Porównuje wynik reguły z opublikowanymi listami dat. Pusta tablica = zgodność. */
export function checkTradingSundays(rules: DayRules): TradingSundayMismatch[] {
  const result: TradingSundayMismatch[] = [];
  for (const [year, expected] of Object.entries(rules.tradingSundays.expected)) {
    const computed = tradingSundays(Number(year), rules);
    const missing = expected.filter((d) => !computed.includes(d));
    const unexpected = computed.filter((d) => !expected.includes(d));
    if (missing.length || unexpected.length) result.push({ year, missing, unexpected });
  }
  return result;
}

export interface DayOverrides {
  /** Dni wolne ustawione przez użytkownika (urlop, US-02). */
  userOff?: readonly CivilDate[];
}

/**
 * Typ dnia. Kolejność pierwszeństwa: dzień wolny użytkownika, święto, niedziela, sobota, dzień roboczy.
 * Niedziela handlowa wypadająca w święto jest świętem.
 */
export function dayType(date: CivilDate, rules: DayRules, overrides: DayOverrides = {}): DayType {
  toDayNumber(date); // walidacja formatu i istnienia daty
  const base = { date, ruleVersion: rules.version };
  if (overrides.userOff?.includes(date)) return { ...base, kind: 'user-off', confidence: 'override' };

  const year = yearOf(date);
  const holiday = holidaysOf(year, rules).find((h) => h.date === date);
  if (holiday) return { ...base, kind: 'holiday', holidayName: holiday.name, confidence: 'rule' };

  const wd = weekday(date);
  if (wd === 0) {
    const kind = tradingSundays(year, rules).includes(date) ? 'sunday-trading' : 'sunday-closed';
    return { ...base, kind, confidence: 'rule' };
  }
  if (wd === 6) return { ...base, kind: 'saturday', confidence: 'rule' };
  return { ...base, kind: 'workday', confidence: 'rule' };
}

/** Etykieta typu dnia po polsku, do interfejsu (US-02). */
export function dayKindLabel(day: DayType): string {
  switch (day.kind) {
    case 'workday':
      return 'dzień roboczy';
    case 'saturday':
      return 'sobota';
    case 'sunday-trading':
      return 'niedziela handlowa';
    case 'sunday-closed':
      return 'niedziela niehandlowa';
    case 'holiday':
      return day.holidayName ?? 'święto';
    case 'user-off':
      return 'dzień wolny';
  }
}
