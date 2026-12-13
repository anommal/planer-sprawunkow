# Status projektu

Bieżący etap: 1

| Nr | Zadanie | Model | Checkpoint | Status |
|---|---|---|---|---|
| 1.1 | Plan etapu 1 | Opus 5.5 | tak | zrobione 2026-12-13 |
| 1.2 | Szkielet projektu, rules.json, testy niedziel handlowych | Opus 5.5 | nie | zrobione 2026-12-13 |
| 1.3 | Skrypt pomiarowy Google + OSM | Opus 5.5 | tak: klucz API | zrobione 2026-12-13 |
| 1.4 | Pomiar i plik do weryfikacji | Opus 5.5 | tak: weryfikacja | w toku |
| 1.5 | Potok GTFS: GitHub Actions + Pages | Opus 5.5 | tak: ustawienia GitHub | do zrobienia |
| 1.6 | Raport bramki 1 | Opus 5.5 | tak: BRAMKA 1 | do zrobienia |
| 2.1 | Architektura web MVP i model danych | Fable 5.2 | tak | do zrobienia |
| 2.2 | Typy dni, szablony, inbox, wklejanie listy | Opus 5.5 | tak: demo | do zrobienia |
| 2.3 | Czasy przejazdu poziom 1 + korekty | Opus 5.5 | nie | do zrobienia |
| 2.4 | Algorytm planera + testy A i B | Fable 5.2 | tak: przegląd planów | do zrobienia |
| 2.5 | RAPTOR na GTFS (poziom 2) | Fable 5.2 | tak: porównanie tras | do zrobienia |
| 2.6 | UI: tablica z przeciąganiem, widok 72 h, szczegóły, korekty, udostępnianie obrazka | Opus 5.5 | tak: demo na iPhonie | do zrobienia |
| 2.7 | Integracje: kalendarz, godziny Google, schowek | Opus 5.5 | tak: OAuth | do zrobienia |
| 2.8 | Codzienne użycie i metryki (min. 2 tygodnie) | Opus 5.5 | tak: co tydzień | do zrobienia |
| 2.9 | Raport bramki 2 | Opus 5.5 | tak: BRAMKA 2 | do zrobienia |
| 3.1 | Architektura SwiftUI + JavaScriptCore | Fable 5.2 | tak | do zrobienia |
| 3.2 | Projekt Xcode, podpis, release.sh | Opus 5.5 | tak: certyfikat | do zrobienia |
| 3.3 | Ekrany, EventKit, powiadomienia, import JSON | Opus 5.5 | tak: tydzień użycia | do zrobienia |
| 3.4 | Raport bramki 3 | Opus 5.5 | tak: BRAMKA 3 | do zrobienia |
| 4.1 | Port modelu danych i reguł dni do Swift | Opus 5.5 | nie | do zrobienia |
| 4.2 | Port planera do Swift | Opus 5.5 | tak: testy zgodne | do zrobienia |
| 4.3 | Port RAPTOR do Swift | Fable 5.2 | tak: testy zgodne | do zrobienia |
| 4.4 | Parser godzin OSM, usunięcie JavaScriptCore | Opus 5.5 | tak: KONIEC | do zrobienia |

## Dziennik
(Claude dopisuje tu datę i jedno zdanie po każdym zadaniu)
- 2026-12-13 — 1.1: plan etapu 1 w docs/PLAN-ETAP-1.md zaakceptowany; próbka 53 miejsc, pomiar w grudniu, commity z adresem GitHub noreply.
- 2026-12-13 — 1.2: szkielet TS + Vitest, rules.json v2026-12-13.1 i moduł typów dni; 28 testów zielonych, listy niedziel handlowych 2026 i 2027 zgodne z regułą.
- 2026-12-13 — 1.3: skrypt `npm run measure` (Google Places + Overpass, plik do weryfikacji, limit 150 zapytań, klucz tylko w nagłówku); 52 testy zielone; czeka na klucz API i próbę na 3 miejscach.
- 2026-12-13 — CP 1.3 zamknięty: próba na 3 miejscach (6 zapytań Google) przeszła; poprawione dopasowanie OSM (duże obiekty, infrastruktura, nazwy miejscowości).
