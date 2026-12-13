// Surowe wyniki pomiaru i plik do ręcznej weryfikacji.

import { weekday } from '../../src/core/days/calendar.ts';
import type { CivilDate } from '../../src/core/model.ts';
import { googleWeek, type GPlace } from './google.ts';
import { formatDay, windowDays, type WeekHours } from './hours.ts';
import { osmWeek, type OsmMatch } from './osm.ts';

export interface SampleRow {
  nr: number;
  nazwa: string;
  adres: string;
  kategoria: string;
}

export interface PlaceRecord {
  input: SampleRow;
  google: { placeId: string | null; place?: GPlace; error?: string };
  osm?: { match: Omit<OsmMatch, 'element'> & { osmId: string } | null; error?: string };
}

export interface RawMeasurement {
  /** Pierwszy dzień 7-dniowego okna (dzień pomiaru). */
  windowStart: CivilDate;
  places: PlaceRecord[];
}

const WD = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];

export function dayLabel(date: CivilDate): string {
  return `${WD[weekday(date)]} ${date.slice(8, 10)}.${date.slice(5, 7)}`;
}

/** Komórka dnia; brak źródła ("brak danych") odróżniony od dnia zamkniętego. */
function dayCell(week: WeekHours, i: number): string {
  return formatDay(week ? week.hours[i] : undefined);
}

export function verificationRows(raw: RawMeasurement): string[][] {
  const days = windowDays(raw.windowStart);
  const header = [
    'nr',
    'nazwa',
    'adres',
    'kategoria',
    'google_nazwa',
    'google_adres',
    'google_mapa',
    'google_status',
    'google_zrodlo',
    'osm_nazwa',
    'osm_odleglosc_m',
    'osm_opening_hours',
    'dopasowanie_ok',
    ...days.flatMap((d) => [`G ${dayLabel(d)}`, `OSM ${dayLabel(d)}`, `RZECZ ${dayLabel(d)}`]),
    'zrodlo_weryfikacji',
    'uwagi',
  ];
  const rows = raw.places.map((p) => {
    const g = p.google.place;
    const gw = g ? googleWeek(g, raw.windowStart) : { source: 'none' as const, week: null };
    const m = p.osm?.match ?? null;
    const at = g?.location ? { lat: g.location.latitude, lon: g.location.longitude } : null;
    const ow = m && at ? osmWeek(m.openingHours, raw.windowStart, at) : { week: null };
    const notes = [p.google.error, p.osm?.error, 'error' in ow ? ow.error : undefined].filter(Boolean).join('; ');
    return [
      String(p.input.nr),
      p.input.nazwa,
      p.input.adres,
      p.input.kategoria,
      g?.displayName?.text ?? (p.google.placeId === null && !p.google.error ? 'NIE ZNALEZIONO' : ''),
      g?.formattedAddress ?? '',
      g?.googleMapsUri ?? '',
      g?.businessStatus ?? '',
      gw.source,
      m?.name ?? '',
      m ? String(m.distanceM) : '',
      m?.openingHours ?? '',
      '',
      ...days.flatMap((_, i) => [dayCell(gw.week, i), dayCell(ow.week, i), '']),
      '',
      notes,
    ];
  });
  return [header, ...rows];
}
