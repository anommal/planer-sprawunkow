// OSM przez Overpass: zbiorcze zapytanie o obiekty z nazwą wokół punktów z Google,
// wybór najlepszego kandydata i zamiana tagu opening_hours na model WeekHours.

import opening_hours from 'opening_hours';
import { addDays, makeDate, toDayNumber } from '../../src/core/days/calendar.ts';
import type { CivilDate } from '../../src/core/model.ts';
import { DAY_MIN, buildWeek, type WeekHours } from './hours.ts';

export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
export const MATCH_RADIUS_M = 75;

export interface Point {
  lat: number;
  lon: number;
}

export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export function overpassQuery(points: Point[], radius = MATCH_RADIUS_M): string {
  const parts = points.map((p) => `nwr(around:${radius},${p.lat.toFixed(6)},${p.lon.toFixed(6)})[name];`);
  return `[out:json][timeout:90];(${parts.join('')});out tags center;`;
}

export function distanceM(a: Point, b: Point): number {
  const R = 6_371_000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Słowa, które nie odróżniają miejsc: nazwy miejscowości i spójniki (po usunięciu polskich znaków). */
const STOP_TOKENS = new Set(['warszawa', 'warszawy', 'warszawie', 'mysiadlo', 'piaseczno', 'na', 'w', 'we', 'im', 'i', 'k']);

/** Minimalne podobieństwo nazw, poniżej którego obiekt nie jest kandydatem. */
export const MIN_NAME_SIMILARITY = 0.5;

export function nameTokens(name: string): Set<string> {
  const plain = name
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ');
  return new Set(plain.split(' ').filter((t) => t.length > 1 && !STOP_TOKENS.has(t)));
}

/** Podobieństwo nazw 0–1: część wspólna tokenów względem krótszej nazwy. */
export function nameSimilarity(a: string, b: string): number {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (!ta.size || !tb.size) return 0;
  let common = 0;
  for (const t of ta) if (tb.has(t)) common++;
  return common / Math.min(ta.size, tb.size);
}

export interface OsmMatch {
  element: OsmElement;
  name: string;
  distanceM: number;
  similarity: number;
  openingHours: string | undefined;
}

/**
 * Maksymalna odległość środka obiektu od punktu z Google. Overpass już wybrał obiekty, których obrys
 * leży w promieniu MATCH_RADIUS_M; środek dużego budynku (centrum handlowe) bywa dalej.
 */
export const MAX_CENTER_DISTANCE_M = 300;

/** Infrastruktura, która często nosi nazwę miejsca, ale ma własne godziny (np. wypożyczalnia rowerów „Westfield Mokotów” 24/7). */
const INFRA_AMENITIES = new Set([
  'atm',
  'bench',
  'bicycle_parking',
  'bicycle_rental',
  'car_sharing',
  'charging_station',
  'parking',
  'parking_entrance',
  'taxi',
  'vending_machine',
  'waste_basket',
]);

/** Najlepszy kandydat: podobna nazwa (do dowolnej z podanych) i mała odległość. null, gdy brak wspólnych słów w nazwie. */
export function matchOsm(names: string[], at: Point, elements: OsmElement[]): OsmMatch | null {
  let best: OsmMatch | null = null;
  let bestScore = -Infinity;
  for (const el of elements) {
    const tags = el.tags ?? {};
    const name = tags.name;
    const pos = el.center ?? (el.lat !== undefined && el.lon !== undefined ? { lat: el.lat, lon: el.lon } : undefined);
    if (!name || !pos || tags.type === 'route' || tags.highway) continue;
    const d = distanceM(at, pos);
    if (d > MAX_CENTER_DISTANCE_M) continue;
    const sim = Math.max(...names.map((n) => nameSimilarity(n, name)));
    if (sim < MIN_NAME_SIMILARITY) continue;
    // Obiekt z godzinami wygrywa remis z obiektem bez godzin (np. budynek o tej samej nazwie).
    const score =
      sim -
      d / 300 +
      (tags.opening_hours ? 0.05 : 0) -
      (tags.amenity && INFRA_AMENITIES.has(tags.amenity) ? 0.5 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = { element: el, name, distanceM: Math.round(d), similarity: sim, openingHours: el.tags?.opening_hours };
    }
  }
  return best;
}

export const WARSAW_TZ = 'Europe/Warsaw';

export function assertWarsawTimezone(): void {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (tz !== WARSAW_TZ) throw new Error(`Strefa czasowa procesu to ${tz}; uruchom z TZ=${WARSAW_TZ}.`);
}

function localDate(date: CivilDate): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

function toAbs(windowStart: CivilDate, t: Date): number {
  const date = makeDate(t.getFullYear(), t.getMonth() + 1, t.getDate());
  return (toDayNumber(date) - toDayNumber(windowStart)) * DAY_MIN + t.getHours() * 60 + t.getMinutes();
}

export interface OsmHoursResult {
  week: WeekHours;
  error?: string;
}

/** Godziny z tagu opening_hours na 7 dni od windowStart, ze świętami PH dla Polski. Wymaga strefy Europe/Warsaw. */
export function osmWeek(value: string | undefined, windowStart: CivilDate, at: Point): OsmHoursResult {
  if (!value) return { week: null };
  assertWarsawTimezone();
  let oh;
  try {
    oh = new opening_hours(value, {
      lat: String(at.lat),
      lon: String(at.lon),
      address: { country_code: 'pl', state: 'województwo mazowieckie' },
    });
  } catch (e) {
    return { week: null, error: `OSM: niepoprawny opening_hours: ${String(e).slice(0, 200)}` };
  }
  // Od dnia przed oknem, żeby przedział zaczęty poprzedniego wieczoru nie trafił do pierwszego dnia.
  const from = localDate(addDays(windowStart, -1));
  const to = localDate(addDays(windowStart, 8));
  const periods = oh.getOpenIntervals(from, to).map(([s, e]) => [toAbs(windowStart, s), toAbs(windowStart, e)] as const);
  return { week: buildWeek(windowStart, periods) };
}
