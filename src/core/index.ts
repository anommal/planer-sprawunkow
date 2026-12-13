// Publiczne API rdzenia. Rdzeń nie zależy od DOM ani od zegara systemowego: czas zawsze przychodzi jako parametr.

export type { CivilDate, DayKind, DayType } from './model.ts';
export type { DayRules, FixedHoliday, MovableHoliday, TradingSundayRule } from './days/rules.ts';
export { addDays, easterSunday, weekday } from './days/calendar.ts';
export {
  checkTradingSundays,
  dayKindLabel,
  dayType,
  holidaysOf,
  tradingSundays,
  type DayOverrides,
  type Holiday,
  type TradingSundayMismatch,
} from './days/days.ts';
