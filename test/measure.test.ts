// Testy skryptu pomiarowego na sztucznych danych, bez sieci.
import { describe, expect, it } from 'vitest';
import { parseCsv, parseCsvObjects, toCsv } from '../tools/measure/csv.ts';
import { CallLimitError, createGoogleClient, googleWeek, type FetchFn, type GPlace } from '../tools/measure/google.ts';
import { buildWeek, formatDay } from '../tools/measure/hours.ts';
import { matchOsm, nameSimilarity, osmWeek, overpassQuery, type OsmElement } from '../tools/measure/osm.ts';
import { dayLabel, verificationRows } from '../tools/measure/report.ts';

const MON = '2026-12-14'; // poniedziałek; okno do niedzieli handlowej 20.12
const H = (h: number, m = 0) => h * 60 + m;
const fmtWeek = (w: ReturnType<typeof buildWeek>) => (w ? w.hours.map(formatDay) : null);

describe('CSV', () => {
  it('czyta pola w cudzysłowach z przecinkami, BOM i CRLF', () => {
    const text = '﻿nazwa,adres\r\n"Szewc, Klucze",KEN 36\r\n"Pub ""No22""",X\r\n';
    expect(parseCsvObjects(text)).toEqual([
      { nazwa: 'Szewc, Klucze', adres: 'KEN 36' },
      { nazwa: 'Pub "No22"', adres: 'X' },
    ]);
  });

  it('zapis i odczyt dają to samo', () => {
    const rows = [['a', 'b,c'], ['"x"', 'wiersz\nnowy']];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });

  it('zgłasza wiersz o złej liczbie pól', () => {
    expect(() => parseCsvObjects('a,b\n1,2,3\n')).toThrow(/wiersz 2/);
  });
});

describe('model godzin', () => {
  it('przedział przez północ należy do dnia otwarcia', () => {
    const w = buildWeek(MON, [[H(16), 1440 + H(2)]]);
    expect(fmtWeek(w)![0]).toBe('16:00-02:00');
    expect(fmtWeek(w)![1]).toBe('zamknięte');
  });

  it('okres wielodniowy dzieli się na pełne doby', () => {
    expect(fmtWeek(buildWeek(MON, [[0, 7 * 1440]]))).toEqual(Array(7).fill('00:00-24:00'));
  });

  it('łączy stykające się przedziały i pomija okresy spoza okna', () => {
    const w = buildWeek(MON, [[H(8), H(12)], [H(12), H(16)], [-H(2), -H(1)], [8 * 1440, 8 * 1440 + 60]]);
    expect(fmtWeek(w)![0]).toBe('08:00-16:00');
  });

  it('rozróżnia brak danych i dzień zamknięty', () => {
    expect(formatDay(undefined)).toBe('brak danych');
    expect(formatDay([])).toBe('zamknięte');
  });
});

describe('Google: normalizacja godzin', () => {
  it('currentOpeningHours z datami, w tym wyjątek w niedzielę handlową', () => {
    const d = (day: number) => ({ year: 2026, month: 12, day });
    const place: GPlace = {
      id: 'x',
      currentOpeningHours: {
        periods: [
          ...[14, 15, 16, 17, 18].map((day) => ({
            open: { hour: 9, minute: 0, date: d(day) },
            close: { hour: 21, minute: 0, date: d(day) },
          })),
          { open: { hour: 9, minute: 0, date: d(19) }, close: { hour: 14, minute: 30, date: d(19) } },
          { open: { hour: 10, minute: 0, date: d(20) }, close: { hour: 18, minute: 0, date: d(20) } },
        ],
      },
      regularOpeningHours: { periods: [] },
    };
    const r = googleWeek(place, MON);
    expect(r.source).toBe('current');
    expect(fmtWeek(r.week)).toEqual([
      '09:00-21:00', '09:00-21:00', '09:00-21:00', '09:00-21:00', '09:00-21:00', '09:00-14:30', '10:00-18:00',
    ]);
  });

  it('bez currentOpeningHours używa regularOpeningHours po dniach tygodnia; pub do 2:00 w piątek', () => {
    const place: GPlace = {
      id: 'x',
      regularOpeningHours: {
        periods: [
          { open: { day: 1, hour: 16, minute: 0 }, close: { day: 1, hour: 23, minute: 0 } },
          { open: { day: 5, hour: 16, minute: 0 }, close: { day: 6, hour: 2, minute: 0 } },
        ],
      },
    };
    const r = googleWeek(place, MON);
    expect(r.source).toBe('regular');
    expect(fmtWeek(r.week)).toEqual(['16:00-23:00', 'zamknięte', 'zamknięte', 'zamknięte', '16:00-02:00', 'zamknięte', 'zamknięte']);
  });

  it('otwarte całą dobę: jeden okres bez zamknięcia', () => {
    const r = googleWeek({ id: 'x', currentOpeningHours: { periods: [{ open: { day: 0, hour: 0, minute: 0 } }] } }, MON);
    expect(fmtWeek(r.week)).toEqual(Array(7).fill('00:00-24:00'));
  });

  it('brak godzin w Google', () => {
    expect(googleWeek({ id: 'x' }, MON)).toEqual({ source: 'none', week: null });
  });
});

describe('Google: klient', () => {
  const KEY = 'fake-test-key-not-a-real-secret'; // celowo bez przedrostka „AIza”, żeby skaner sekretów GitHub nie zgłaszał alarmu

  function fakeFetch(responses: Array<{ status: number; body: unknown }>) {
    const calls: Array<{ url: string; init: Parameters<FetchFn>[1] }> = [];
    const fn: FetchFn = async (url, init) => {
      calls.push({ url, init });
      const r = responses.shift()!;
      return { ok: r.status < 400, status: r.status, text: async () => JSON.stringify(r.body) };
    };
    return { fn, calls };
  }

  it('klucz tylko w nagłówku; Text Search prosi wyłącznie o places.id', async () => {
    const { fn, calls } = fakeFetch([{ status: 200, body: { places: [{ id: 'ChIJ1' }] } }, { status: 200, body: { id: 'ChIJ1' } }]);
    const g = createGoogleClient({ apiKey: KEY, fetch: fn, maxCalls: 10 });
    expect(await g.textSearchId('Lidl, Fort Służew 2')).toBe('ChIJ1');
    await g.details('ChIJ1');
    expect(calls.every((c) => !c.url.includes(KEY))).toBe(true);
    expect(calls[0]!.init.headers['X-Goog-Api-Key']).toBe(KEY);
    expect(calls[0]!.init.headers['X-Goog-FieldMask']).toBe('places.id');
    expect(calls[1]!.init.headers['X-Goog-FieldMask']).toContain('currentOpeningHours');
    expect(g.calls).toBe(2);
  });

  it('komunikat błędu nie zawiera klucza, nawet gdy serwer go odeśle', async () => {
    const { fn } = fakeFetch([{ status: 403, body: { error: `API key ${KEY} not valid` } }]);
    const g = createGoogleClient({ apiKey: KEY, fetch: fn, maxCalls: 10 });
    const err = await g.textSearchId('x').catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain('HTTP 403');
    expect((err as Error).message).not.toContain(KEY);
  });

  it('twardy limit zapytań', async () => {
    const { fn, calls } = fakeFetch([{ status: 200, body: {} }]);
    const g = createGoogleClient({ apiKey: KEY, fetch: fn, maxCalls: 1 });
    await g.textSearchId('a');
    await expect(g.textSearchId('b')).rejects.toBeInstanceOf(CallLimitError);
    expect(calls).toHaveLength(1);
  });

  it('bez klucza nie startuje', () => {
    expect(() => createGoogleClient({ apiKey: '', fetch: fakeFetch([]).fn, maxCalls: 1 })).toThrow(/GOOGLE_MAPS_API_KEY/);
  });
});

describe('OSM', () => {
  const at = { lat: 52.1500, lon: 21.0300 };
  const el = (id: number, name: string, dLat: number, tags: Record<string, string> = {}): OsmElement => ({
    type: 'node',
    id,
    lat: at.lat + dLat,
    lon: at.lon,
    tags: { name, ...tags },
  });

  it('podobieństwo nazw ignoruje wielkość liter, polskie znaki i interpunkcję', () => {
    expect(nameSimilarity('Apteka Dr.Max', 'Dr. Max')).toBe(1);
    expect(nameSimilarity('Żabka', 'zabka')).toBe(1);
    expect(nameSimilarity('Delikatesy CM (Gildia)', 'Lidl')).toBe(0);
  });

  it('wybiera podobną nazwę blisko punktu; pomija obiekty dalej niż promień', () => {
    const elements = [el(1, 'Apteka Słoneczna', 0.0003, { opening_hours: 'Mo-Fr 08:00-20:00' }), el(2, 'Apteka Słoneczna', 0.002), el(3, 'Kebab', 0)];
    const m = matchOsm(['Apteka Słoneczna'], at, elements);
    expect(m?.element.id).toBe(1);
    expect(m?.distanceM).toBe(33);
    expect(matchOsm(['Lidl'], at, elements)).toBeNull();
  });

  it('centrum handlowe ze środkiem 99 m dalej wygrywa z wypożyczalnią rowerów o tej samej nazwie (Westfield Mokotów)', () => {
    const elements: OsmElement[] = [
      { ...el(1, 'Westfield Mokotów', 0.00065, { amenity: 'bicycle_rental', opening_hours: '24/7' }) },
      { type: 'way', id: 2, center: { lat: at.lat + 0.00089, lon: at.lon }, tags: { name: 'Westfield Mokotów', shop: 'mall', opening_hours: 'Mo-Sa 10:00-22:00; Su 10:00-21:00' } },
    ];
    expect(matchOsm(['Westfield Mokotów'], at, elements)?.element.id).toBe(2);
  });

  it('pomija linie komunikacyjne, ulice i obiekty ze środkiem dalej niż 300 m', () => {
    const elements: OsmElement[] = [
      { type: 'relation', id: 1, center: { lat: at.lat, lon: at.lon }, tags: { name: 'Bus 709: Piaseczno => Metro Wilanowska', type: 'route' } },
      { type: 'way', id: 2, center: { lat: at.lat, lon: at.lon }, tags: { name: 'Przedsiębiorców', highway: 'service' } },
      el(3, 'Piaseczno Outlet', 0.004),
    ];
    expect(matchOsm(['Bus Piaseczno', 'Przedsiębiorców 7 Piaseczno'], at, elements)).toBeNull();
  });

  it('wspólna nazwa miejscowości to za mało (Król Materacy Mysiadło ≠ Stacja Uzdatniania Wody Mysiadło)', () => {
    const elements = [el(1, 'Stacja Uzdatniania Wody Mysiadło', 0.0008), el(2, 'Kler', 0.0004, { shop: 'furniture' })];
    expect(matchOsm(['Materace i łóżka - Salon Król Materacy Mysiadło k. Warszawy'], at, elements)).toBeNull();
  });

  it('zapytanie Overpass ma jeden blok na punkt', () => {
    expect(overpassQuery([at, at])).toBe(
      '[out:json][timeout:90];(nwr(around:75,52.150000,21.030000)[name];nwr(around:75,52.150000,21.030000)[name];);out tags center;',
    );
  });

  it('opening_hours: dni robocze, sobota, niedziela zamknięta', () => {
    const r = osmWeek('Mo-Fr 08:00-20:00; Sa 09:00-14:00; Su off', MON, at);
    expect(fmtWeek(r.week)).toEqual(['08:00-20:00', '08:00-20:00', '08:00-20:00', '08:00-20:00', '08:00-20:00', '09:00-14:00', 'zamknięte']);
  });

  it('opening_hours: przez północ i całą dobę', () => {
    expect(fmtWeek(osmWeek('Fr 18:00-02:00', MON, at).week)![4]).toBe('18:00-02:00');
    expect(fmtWeek(osmWeek('24/7', MON, at).week)).toEqual(Array(7).fill('00:00-24:00'));
  });

  it('opening_hours: święto PH zamyka sklep w Wigilię i Boże Narodzenie', () => {
    const r = osmWeek('Mo-Sa 09:00-18:00; PH off', '2026-12-21', at);
    expect(fmtWeek(r.week)).toEqual(['09:00-18:00', '09:00-18:00', '09:00-18:00', 'zamknięte', 'zamknięte', 'zamknięte', 'zamknięte']);
  });

  it('opening_hours: brak tagu i niepoprawna wartość', () => {
    expect(osmWeek(undefined, MON, at)).toEqual({ week: null });
    const bad = osmWeek('kiedyś tam', MON, at);
    expect(bad.week).toBeNull();
    expect(bad.error).toMatch(/niepoprawny/);
  });
});

describe('plik do weryfikacji', () => {
  it('etykiety dni po polsku', () => {
    expect(dayLabel('2026-12-20')).toBe('nd 20.12');
  });

  it('ma kolumny G, OSM i RZECZ dla 7 dni oraz oznacza miejsce nieznalezione w Google', () => {
    const rows = verificationRows({
      windowStart: MON,
      places: [
        { input: { nr: 1, nazwa: 'Apteka', adres: 'Roentgena 5', kategoria: 'apteka' }, google: { placeId: null } },
        {
          input: { nr: 2, nazwa: 'Lidl', adres: 'Fort Służew 2', kategoria: 'sklep spożywczy' },
          google: {
            placeId: 'ChIJ2',
            place: {
              id: 'ChIJ2',
              displayName: { text: 'Lidl' },
              location: { latitude: at().lat, longitude: at().lon },
              regularOpeningHours: { periods: [{ open: { day: 1, hour: 6, minute: 0 }, close: { day: 1, hour: 22, minute: 0 } }] },
            },
          },
          osm: { match: { name: 'Lidl', distanceM: 10, similarity: 1, openingHours: 'Mo 06:00-22:00', osmId: 'way/1' } },
        },
      ],
    });
    const [header, r1, r2] = rows as [string[], string[], string[]];
    expect(header).toHaveLength(13 + 21 + 2);
    expect(header.slice(13, 16)).toEqual(['G pn 14.12', 'OSM pn 14.12', 'RZECZ pn 14.12']);
    expect(r1[4]).toBe('NIE ZNALEZIONO');
    expect(r1[13]).toBe('brak danych');
    expect(r2.slice(13, 16)).toEqual(['06:00-22:00', '06:00-22:00', '']);
    expect(r2[16]).toBe('zamknięte');
    expect(rows.every((r) => r.length === header.length)).toBe(true);
  });

  function at() {
    return { lat: 52.15, lon: 21.03 };
  }
});
