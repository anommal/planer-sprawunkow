// Kształt pliku rules/rules.json (PRD 6.3). Plik jest danymi, nie kodem: zmiana przepisów to nowa wersja pliku.

import type { CivilDate } from '../model.ts';

export interface FixedHoliday {
  /** MM-DD */
  date: string;
  name: string;
  /** Pierwszy rok obowiązywania, np. Wigilia od 2025. */
  fromYear?: number;
  /** Ostatni rok obowiązywania. */
  toYear?: number;
}

export interface MovableHoliday {
  daysAfterEaster: number;
  name: string;
}

export type TradingSundayRule =
  | { kind: 'lastSundayOfMonth'; months: number[] }
  | { kind: 'sundayBeforeEaster' }
  | { kind: 'sundaysBeforeChristmas'; count: number };

export interface DayRules {
  version: string;
  holidays: { fixed: FixedHoliday[]; movable: MovableHoliday[] };
  tradingSundays: {
    rules: TradingSundayRule[];
    /** Opublikowane listy dat na wybrane lata; potok porównuje z nimi wynik reguły. */
    expected: Record<string, CivilDate[]>;
  };
  sundayTradingBan: { appliesToOsm: string[]; exemptOsm: string[]; note?: string };
}
