// Klient Google Places API (New) dla pomiaru oraz normalizacja godzin do modelu WeekHours.
//
// Klucz idzie wyłącznie w nagłówku X-Goog-Api-Key, nigdy w adresie URL. Żaden komunikat nie zawiera klucza.

import { makeDate, weekday } from '../../src/core/days/calendar.ts';
import type { CivilDate } from '../../src/core/model.ts';
import { DAY_MIN, absMinutes, buildWeek, windowDays, type WeekHours } from './hours.ts';

const BASE = 'https://places.googleapis.com/v1';

/** Text Search Essentials (IDs Only): bezpłatne bez limitu. */
export const TEXT_SEARCH_FIELDS = 'places.id';

/** Place Details Enterprise (najwyższe pole: godziny), jedno zdarzenie na zapytanie. */
export const DETAILS_FIELDS = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'googleMapsUri',
  'businessStatus',
  'utcOffsetMinutes',
  'currentOpeningHours',
  'regularOpeningHours',
].join(',');

export interface GPoint {
  day?: number; // 0 = niedziela
  hour?: number;
  minute?: number;
  date?: { year: number; month: number; day: number };
  truncated?: boolean;
}
export interface GPeriod {
  open: GPoint;
  close?: GPoint;
}
export interface GOpeningHours {
  periods?: GPeriod[];
  weekdayDescriptions?: string[];
}
export interface GPlace {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  googleMapsUri?: string;
  businessStatus?: string;
  utcOffsetMinutes?: number;
  currentOpeningHours?: GOpeningHours;
  regularOpeningHours?: GOpeningHours;
}

export type FetchFn = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

export interface GoogleClientOptions {
  apiKey: string;
  fetch: FetchFn;
  /** Twardy limit zapytań na jedno uruchomienie. */
  maxCalls: number;
}

export class CallLimitError extends Error {}

export function createGoogleClient({ apiKey, fetch, maxCalls }: GoogleClientOptions) {
  if (!apiKey) throw new Error('Brak klucza Google: ustaw zmienną GOOGLE_MAPS_API_KEY.');
  let calls = 0;
  const redact = (s: string) => s.split(apiKey).join('[klucz]');

  async function request(url: string, fieldMask: string, body?: unknown): Promise<unknown> {
    if (calls >= maxCalls) throw new CallLimitError(`Osiągnięto limit ${maxCalls} zapytań do Google w tym uruchomieniu.`);
    calls++;
    const headers: Record<string, string> = { 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': fieldMask };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const init = body === undefined ? { method: 'GET', headers } : { method: 'POST', headers, body: JSON.stringify(body) };
    let res;
    try {
      res = await fetch(url, init);
    } catch (e) {
      throw new Error(redact(`Google: błąd sieci: ${e instanceof Error ? e.message : String(e)}`));
    }
    const text = await res.text();
    if (!res.ok) throw new Error(redact(`Google: HTTP ${res.status}: ${text.slice(0, 500)}`));
    return JSON.parse(text);
  }

  return {
    get calls() {
      return calls;
    },
    /** place_id najlepszego wyniku albo null. */
    async textSearchId(query: string): Promise<string | null> {
      const data = (await request(`${BASE}/places:searchText`, TEXT_SEARCH_FIELDS, {
        textQuery: query,
        languageCode: 'pl',
        regionCode: 'PL',
        pageSize: 1,
      })) as { places?: { id: string }[] };
      return data.places?.[0]?.id ?? null;
    },
    async details(placeId: string): Promise<GPlace> {
      return (await request(
        `${BASE}/places/${encodeURIComponent(placeId)}?languageCode=pl&regionCode=PL`,
        DETAILS_FIELDS,
      )) as GPlace;
    },
  };
}

export type GoogleClient = ReturnType<typeof createGoogleClient>;

export type GoogleHoursSource = 'current' | 'regular' | 'none';

const toMin = (p: GPoint) => (p.hour ?? 0) * 60 + (p.minute ?? 0);
const pointDate = (p: GPoint): CivilDate | null => (p.date ? makeDate(p.date.year, p.date.month, p.date.day) : null);

/** Godziny Google na 7 dni od windowStart. currentOpeningHours ma pierwszeństwo przed regularOpeningHours. */
export function googleWeek(place: GPlace, windowStart: CivilDate): { source: GoogleHoursSource; week: WeekHours } {
  const current = place.currentOpeningHours?.periods;
  if (current?.length) return { source: 'current', week: periodsToWeek(current, windowStart) };
  const regular = place.regularOpeningHours?.periods;
  if (regular?.length) return { source: 'regular', week: periodsToWeek(regular, windowStart) };
  return { source: 'none', week: null };
}

function periodsToWeek(periods: GPeriod[], windowStart: CivilDate): WeekHours {
  const days = windowDays(windowStart);
  // Otwarte całą dobę: jeden okres bez zamknięcia (Google: open day 0, 00:00).
  if (periods.length === 1 && !periods[0]!.close) return buildWeek(windowStart, [[0, 7 * DAY_MIN]]);

  const abs: [number, number][] = [];
  for (const p of periods) {
    const close = p.close;
    if (!close) continue;
    const openDate = pointDate(p.open);
    // Daty dni, na które przypada otwarcie: z pola date albo z dnia tygodnia.
    const starts = openDate
      ? [absMinutes(windowStart, openDate, p.open.hour ?? 0, p.open.minute ?? 0)]
      : days.flatMap((d, i) => (weekday(d) === p.open.day ? [i * DAY_MIN + toMin(p.open)] : []));
    for (const start of starts) {
      const closeDate = pointDate(close);
      let end: number;
      if (openDate && closeDate) end = absMinutes(windowStart, closeDate, close.hour ?? 0, close.minute ?? 0);
      else {
        const dayDiff = ((close.day ?? 0) - (p.open.day ?? 0) + 7) % 7;
        end = start - toMin(p.open) + dayDiff * DAY_MIN + toMin(close);
        if (end <= start) end += 7 * DAY_MIN;
      }
      abs.push([start, end]);
    }
  }
  return buildWeek(windowStart, abs);
}
