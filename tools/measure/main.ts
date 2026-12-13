/// <reference types="node" />
// Pomiar godzin otwarcia: Google Places + OSM dla próbki z data/probka.csv (zadanie 1.3, PRD 13 etap 1).
//
// Użycie (TZ ustawia skrypt npm):
//   npm run measure -- --dry-run            ile zapytań, bez sieci i bez klucza
//   npm run measure -- --limit 3            pierwsze 3 miejsca
//   npm run measure -- --only 5,12          ponownie tylko wiersze 5 i 12
//   npm run measure -- --osm-only           tylko OSM, bez zapytań do Google
// Klucz: zmienna środowiskowa GOOGLE_MAPS_API_KEY. Skrypt nigdy jej nie wypisuje.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { parseCsvObjects, toCsv } from './csv.ts';
import { CallLimitError, createGoogleClient, type FetchFn } from './google.ts';
import { assertWarsawTimezone, matchOsm, OVERPASS_URL, overpassQuery, type OsmElement } from './osm.ts';
import { verificationRows, type PlaceRecord, type RawMeasurement, type SampleRow } from './report.ts';

export const MAX_GOOGLE_CALLS = 150;
const USER_AGENT = 'planer-sprawunkow-pomiar/0.1';

function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date());
}

function readSample(path: string): SampleRow[] {
  return parseCsvObjects(readFileSync(path, 'utf8')).map((r, i) => {
    if (!r.nazwa || !r.adres) throw new Error(`${path}: wiersz ${i + 1} bez nazwy lub adresu`);
    return { nr: i + 1, nazwa: r.nazwa, adres: r.adres, kategoria: r.kategoria ?? '' };
  });
}

function writeJsonAtomic(path: string, data: unknown): void {
  writeFileSync(`${path}.tmp`, JSON.stringify(data, null, 2));
  renameSync(`${path}.tmp`, path);
}

/** Overpass bywa przeciążony (HTTP 429, 502, 504): do 3 prób z przerwą 10 s i 30 s. */
async function fetchOverpass(query: string): Promise<OsmElement[]> {
  const delays = [10_000, 30_000];
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
      body: new URLSearchParams({ data: query }).toString(),
    });
    if (res.ok) return ((await res.json()) as { elements: OsmElement[] }).elements;
    const delay = delays[attempt];
    if (![429, 502, 503, 504].includes(res.status) || delay === undefined) throw new Error(`Overpass: HTTP ${res.status}`);
    console.log(`Overpass: HTTP ${res.status}, ponawiam za ${delay / 1000} s…`);
    await new Promise((r) => setTimeout(r, delay));
  }
}

async function main(): Promise<void> {
  assertWarsawTimezone();
  const { values } = parseArgs({
    options: {
      'dry-run': { type: 'boolean', default: false },
      'osm-only': { type: 'boolean', default: false },
      limit: { type: 'string' },
      only: { type: 'string' },
      date: { type: 'string' },
      input: { type: 'string', default: 'data/probka.csv' },
    },
  });
  const date = values.date ?? today();
  const outDir = join('data', 'pomiar', date);
  const rawPath = join(outDir, 'surowe.json');

  let sample = readSample(values.input!);
  if (values.only) {
    const only = new Set(values.only.split(',').map((s) => Number(s.trim())));
    sample = sample.filter((r) => only.has(r.nr));
  }
  if (values.limit) sample = sample.slice(0, Number(values.limit));

  const raw: RawMeasurement = existsSync(rawPath)
    ? (JSON.parse(readFileSync(rawPath, 'utf8')) as RawMeasurement)
    : { windowStart: date, places: [] };
  const byNr = new Map(raw.places.map((p) => [p.input.nr, p]));

  // Ponawiamy Google tylko dla nowych miejsc, nieudanych albo wskazanych przez --only.
  const todo = values['osm-only']
    ? []
    : sample.filter((r) => values.only || !byNr.get(r.nr)?.google.place);
  const planned = todo.length * 2;

  console.log(`Próbka: ${sample.length} miejsc. Okno: 7 dni od ${date}. Wynik: ${outDir}`);
  console.log(`Zapytania Google do wykonania: ${planned} (${todo.length} × Text Search IDs Only + ${todo.length} × Place Details Enterprise). Limit: ${MAX_GOOGLE_CALLS}.`);
  if (values['dry-run']) return;
  if (planned > MAX_GOOGLE_CALLS) throw new Error(`Plan przekracza limit ${MAX_GOOGLE_CALLS} zapytań. Użyj --limit albo --only.`);

  mkdirSync(outDir, { recursive: true });
  const fetchFn: FetchFn = (url, init) => fetch(url, init);

  if (todo.length) {
    const google = createGoogleClient({ apiKey: process.env.GOOGLE_MAPS_API_KEY ?? '', fetch: fetchFn, maxCalls: MAX_GOOGLE_CALLS });
    for (const row of todo) {
      const rec: PlaceRecord = { input: row, google: { placeId: null } };
      try {
        rec.google.placeId = await google.textSearchId(`${row.nazwa}, ${row.adres}`);
        if (rec.google.placeId) rec.google.place = await google.details(rec.google.placeId);
      } catch (e) {
        if (e instanceof CallLimitError) throw e;
        rec.google.error = e instanceof Error ? e.message : String(e);
      }
      byNr.set(row.nr, { ...rec, ...(byNr.get(row.nr)?.osm ? { osm: byNr.get(row.nr)!.osm! } : {}) });
      raw.places = [...byNr.values()].sort((a, b) => a.input.nr - b.input.nr);
      writeJsonAtomic(rawPath, raw);
      const name = rec.google.place?.displayName?.text ?? (rec.google.error ? 'BŁĄD' : 'nie znaleziono');
      console.log(`  ${String(row.nr).padStart(2)}. ${row.nazwa} → ${name}`);
    }
    console.log(`Wykonane zapytania Google: ${google.calls}.`);
  }

  // OSM: jedno zbiorcze zapytanie dla wszystkich miejsc z lokalizacją Google.
  const located = [...byNr.values()].filter((p) => p.google.place?.location);
  if (located.length) {
    const points = located.map((p) => ({ lat: p.google.place!.location!.latitude, lon: p.google.place!.location!.longitude }));
    try {
      const elements = await fetchOverpass(overpassQuery(points));
      located.forEach((p, i) => {
        const names = [p.input.nazwa, p.google.place!.displayName?.text ?? ''].filter(Boolean);
        const m = matchOsm(names, points[i]!, elements);
        p.osm = {
          match: m && {
            name: m.name,
            distanceM: m.distanceM,
            similarity: m.similarity,
            openingHours: m.openingHours,
            osmId: `${m.element.type}/${m.element.id}`,
          },
        };
      });
      console.log(`OSM: ${elements.length} obiektów w pobliżu, dopasowano ${located.filter((p) => p.osm?.match).length} z ${located.length}.`);
    } catch (e) {
      console.error(`OSM nie powiodło się (${e instanceof Error ? e.message : String(e)}); uruchom ponownie z --osm-only.`);
    }
    raw.places = [...byNr.values()].sort((a, b) => a.input.nr - b.input.nr);
    writeJsonAtomic(rawPath, raw);
  }

  // Nie nadpisujemy pliku, który mógł już zostać częściowo wypełniony.
  let csvPath = join(outDir, 'do-weryfikacji.csv');
  if (existsSync(csvPath)) csvPath = join(outDir, 'do-weryfikacji-nowy.csv');
  writeFileSync(csvPath, toCsv(verificationRows(raw)));
  console.log(`Plik do weryfikacji: ${csvPath}`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
});
