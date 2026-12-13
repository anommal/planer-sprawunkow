// Typy modelu danych z PRD, sekcja 3. Dodawane stopniowo, w miarę jak powstają moduły rdzenia.

/** Data kalendarzowa w strefie Europe/Warsaw, format RRRR-MM-DD, np. "2026-12-13". */
export type CivilDate = string;

export type DayKind =
  | 'workday'
  | 'saturday'
  | 'sunday-trading'
  | 'sunday-closed'
  | 'holiday'
  | 'user-off';

/** Typ dnia, wyliczany lokalnie. */
export interface DayType {
  date: CivilDate;
  kind: DayKind;
  holidayName?: string;
  /** Wersja reguł świąt i niedziel handlowych (pole `version` z rules.json). */
  ruleVersion: string;
  confidence: 'rule' | 'override';
}
