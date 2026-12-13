import { describe, expect, it } from 'vitest';
import rulesJson from '../rules/rules.json' with { type: 'json' };
import {
  addDays,
  checkTradingSundays,
  dayKindLabel,
  dayType,
  easterSunday,
  holidaysOf,
  tradingSundays,
  weekday,
  type DayRules,
} from '../src/core/index.ts';

const rules = rulesJson as DayRules;
const kind = (date: string) => dayType(date, rules).kind;

describe('kalendarz', () => {
  it('liczy dzień tygodnia', () => {
    expect(weekday('2026-12-13')).toBe(0); // niedziela
    expect(weekday('2027-01-09')).toBe(6); // sobota
    expect(weekday('2026-12-15')).toBe(2); // wtorek
  });

  it('dodaje dni przez granicę roku i lutego przestępnego', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('odrzuca niepoprawne i nieistniejące daty', () => {
    expect(() => dayType('2026-02-30', rules)).toThrow(/Nieistniejąca/);
    expect(() => dayType('13.12.2026', rules)).toThrow(/format/);
  });

  it.each([
    [1818, '1818-03-22'], // najwcześniejsza możliwa
    [1943, '1943-04-25'], // najpóźniejsza możliwa
    [2000, '2000-04-23'],
    [2024, '2024-03-31'],
    [2025, '2025-04-20'],
    [2026, '2026-04-05'],
    [2027, '2027-03-28'],
    [2028, '2028-04-16'],
    [2038, '2038-04-25'],
  ])('Wielkanoc %i = %s', (year, date) => {
    expect(easterSunday(year)).toBe(date);
  });
});

describe('święta', () => {
  it('lista świąt 2026 zawiera święta stałe i ruchome', () => {
    const h = Object.fromEntries(holidaysOf(2026, rules).map((x) => [x.date, x.name]));
    expect(Object.keys(h)).toHaveLength(14);
    expect(h['2026-04-05']).toBe('Wielkanoc');
    expect(h['2026-04-06']).toBe('Poniedziałek Wielkanocny');
    expect(h['2026-05-24']).toBe('Zielone Świątki');
    expect(h['2026-06-04']).toBe('Boże Ciało');
    expect(h['2026-12-24']).toBe('Wigilia Bożego Narodzenia');
  });

  it('Wigilia jest dniem wolnym od 2025, wcześniej nie', () => {
    expect(kind('2024-12-24')).toBe('workday');
    expect(dayType('2025-12-24', rules)).toMatchObject({ kind: 'holiday', holidayName: 'Wigilia Bożego Narodzenia' });
  });

  it('święto w niedzielę jest świętem, nie niedzielą niehandlową', () => {
    expect(kind('2026-04-05')).toBe('holiday');
  });

  it('święto w sobotę jest świętem', () => {
    expect(dayType('2026-08-15', rules)).toMatchObject({ kind: 'holiday', holidayName: 'Wniebowzięcie Najświętszej Maryi Panny' });
  });
});

describe('niedziele handlowe (PRD 6.3)', () => {
  it.each(Object.entries(rulesJson.tradingSundays.expected))('reguła daje opublikowaną listę na %s', (year, expected) => {
    expect(tradingSundays(Number(year), rules)).toEqual(expected);
  });

  it('w 2026 jest 8 niedziel handlowych', () => {
    expect(tradingSundays(2026, rules)).toHaveLength(8);
  });

  it('kontrola potoku przechodzi dla bieżących reguł', () => {
    expect(checkTradingSundays(rules)).toEqual([]);
  });

  it('kontrola potoku wykrywa rozbieżność', () => {
    const broken: DayRules = {
      ...rules,
      tradingSundays: {
        ...rules.tradingSundays,
        rules: rules.tradingSundays.rules.map((r) => (r.kind === 'sundaysBeforeChristmas' ? { ...r, count: 2 } : r)),
      },
    };
    expect(checkTradingSundays(broken)).toEqual([
      { year: '2026', missing: ['2026-12-06'], unexpected: [] },
      { year: '2027', missing: ['2027-12-05'], unexpected: [] },
    ]);
  });
});

describe('typ dnia: US-02', () => {
  it('2027-01-10 to niedziela niehandlowa', () => {
    const day = dayType('2027-01-10', rules);
    expect(day.kind).toBe('sunday-closed');
    expect(dayKindLabel(day)).toBe('niedziela niehandlowa');
  });

  it('2026-12-13 to niedziela handlowa', () => {
    const day = dayType('2026-12-13', rules);
    expect(day.kind).toBe('sunday-trading');
    expect(dayKindLabel(day)).toBe('niedziela handlowa');
  });

  it('urlop w środę zmienia typ dnia na wolny użytkownika', () => {
    const day = dayType('2026-12-16', rules, { userOff: ['2026-12-16'] });
    expect(day).toEqual({ date: '2026-12-16', kind: 'user-off', ruleVersion: rules.version, confidence: 'override' });
    expect(kind('2026-12-17')).toBe('workday');
  });

  it('typ dnia zapisuje wersję reguł', () => {
    expect(dayType('2026-12-15', rules).ruleVersion).toBe('2026-12-13.1');
  });
});

describe('typy dni w scenariuszach z PRD 12', () => {
  it('scenariusz A: wtorek–czwartek to dni robocze', () => {
    expect(['2026-12-15', '2026-12-16', '2026-12-17'].map(kind)).toEqual(['workday', 'workday', 'workday']);
  });

  it('scenariusz B: sobota 9.01.2027, niedziela niehandlowa 10.01, poniedziałek roboczy 11.01', () => {
    expect(['2027-01-09', '2027-01-10', '2027-01-11'].map(kind)).toEqual(['saturday', 'sunday-closed', 'workday']);
  });

  it('scenariusz B: Trzech Króli 6.01.2027 to środa i święto, a pierwsza niedziela handlowa 2027 to 31.01', () => {
    expect(weekday('2027-01-06')).toBe(3);
    expect(dayType('2027-01-06', rules).holidayName).toBe('Święto Trzech Króli');
    expect(kind('2027-01-31')).toBe('sunday-trading');
  });
});
