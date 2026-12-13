# Plan etapu 1 — ryzyko danych

Stan: 2026-12-13, wersja robocza do akceptacji na checkpoincie 1.1.
Cel etapu (PRD, sekcja 13): zmierzyć, jak trafne są godziny otwarcia w Google i w OSM (OpenStreetMap) na próbce miejsc (PRD: 30; nasza próbka ma 53), oraz uruchomić potok danych (sekcja 6.4).

Bramka 1:
- co najmniej 90% miejsc z próbki ma w Google godziny zgodne z rzeczywistością,
- potok publikuje manifest codziennie bez błędów przez 5 dni,
- paczka GTFS (General Transit Feed Specification, format rozkładów) po kompresji ma poniżej 10 MB.

## 1. Struktura repozytorium i narzędzia

```text
planer-sprawunkow/
├─ src/core/            rdzeń TS: bez DOM, czas zawsze jako parametr
│  └─ days/             święta, niedziele handlowe, typ dnia (1.2)
├─ rules/rules.json     reguły dni, wersjonowane (1.2)
├─ tools/measure/       jednorazowy skrypt pomiaru godzin Google + OSM (1.3)
├─ pipeline/            skrypty potoku: GTFS, reguły, manifest (1.5)
├─ test/                testy Vitest + małe sztuczne dane wejściowe (fixtures)
├─ .github/workflows/   data.yml: cron potoku (1.5)
├─ docs/                PRD, STATUS, ten plan, raport bramki (1.6)
└─ data/                prywatne, w .gitignore: próbka, wyniki pomiaru
```

Na etap 1 wystarczy jeden pakiet npm. Podział na moduły (rdzeń, aplikacja web, potok) to decyzja zadania 2.1.

| Narzędzie | Uzasadnienie |
|---|---|
| Node 26 (masz go już zainstalowanego) | Uruchamia pliki `.ts` bez kompilacji (wbudowane usuwanie typów), więc nie potrzeba tsx ani ts-node. |
| TypeScript, tryb `strict`, `tsc --noEmit` | Wymóg CLAUDE.md; sprawdza typy bez osobnego kroku budowania. |
| Vitest | Szybki, obsługuje TS i ESM bez konfiguracji; ten sam runner posłuży w etapie 2. |
| opening_hours (npm), od 1.3 | Parsuje tag `opening_hours` z OSM na konkretne przedziały na 7 dni, żeby porównać je z Google; PRD i tak go przewiduje (6.2.6). |
| fflate (npm), od 1.5 | Rozpakowuje GTFS i kompresuje paczkę w czystym JS, bez narzędzi systemowych, więc działa tak samo lokalnie i w GitHub Actions. |
| GitHub Actions + Pages | Darmowe dla publicznego repozytorium (twoje repo jest publiczne); wariant z PRD 6.4. |
| Bez ESLint i Prettier na razie | Mniej zależności; `tsc --strict` i testy wystarczą na etap 1. Wrócę do tego w 2.1. |

Klienty Google i Overpass będą na wbudowanym `fetch`, a parser CSV własny, krótki i z testami.

## 2. Zadania 1.2–1.6: kolejność i wyniki

Kolejność różni się od tabeli w jednym miejscu: potok (1.5) startuje, zanim skończysz weryfikację (1.4). Bramka wymaga 5 dni działania potoku, a ty potrzebujesz kilku dni na sprawdzenie 53 miejsc. Te dwa okresy mogą się nakładać.

```text
1.2 → 1.3 ─[CP: klucz API]→ uruchamiasz pomiar → 1.5 ─[CP: GitHub]→ 5 dni potoku ─┐
                                                └→ weryfikujesz 53 miejsca → 1.4 ─[CP]┴→ 1.6 BRAMKA
```

**1.2 Szkielet, rules.json, testy niedziel handlowych** (bez checkpointu)
- `package.json`, `tsconfig.json`, Vitest, skrypty `npm test` i `npm run typecheck`.
- `rules/rules.json` v1: święta stałe (z Wigilią od 2025), ruchome liczone od Wielkanocy, reguła niedziel handlowych, lista kategorii z wyjątkiem ustawowym (apteka, stacja paliw i inne; do potwierdzenia).
- `src/core/days`: `easterDate(year)`, `tradingSundays(year)`, `dayType(date, rules, overrides)` zwracające `DayType` z PRD.
- Testy: lista 2026 z PRD (8 dat), lista 2027, US-02 (2027-01-10 niehandlowa, 2026-12-13 handlowa), typy dni ze scenariusza B, daty Wielkanocy dla kilku lat, Wigilia, `user-off`.
- Wynik: zielone testy i commit.

**1.3 Skrypt pomiarowy Google + OSM** (checkpoint: klucz API)
- Wejście: `data/probka.csv` (nazwa, adres, kategoria).
- Na każde miejsce:
  1. Google Text Search z polem `places.id` (wariant tylko identyfikator).
  2. Place Details z polami `displayName`, `formattedAddress`, `location`, `currentOpeningHours`, `regularOpeningHours`, `businessStatus`. Jedno zdarzenie Enterprise, które obejmuje też tańsze pola, więc lokalizacja nie kosztuje dodatkowo.
  3. Jedno zbiorcze zapytanie Overpass: obiekty z nazwą w promieniu ok. 75 m od punktu z Google, z tagiem `opening_hours`.
- Normalizacja obu źródeł do przedziałów na 7 dni od daty pomiaru.
- Bezpieczniki:
  - `--dry-run` liczy planowane zapytania i nic nie wysyła,
  - `--limit N` ogranicza liczbę miejsc,
  - twardy limit 150 zapytań do Google na uruchomienie.
- Klucz pochodzi wyłącznie ze zmiennej środowiskowej i idzie w nagłówku `X-Goog-Api-Key`, nie w adresie URL. Skrypt nigdy go nie wypisuje, także w komunikatach błędów.
- Testy na sztucznych odpowiedziach, bez sieci.
- Wynik: skrypt i polecenie dla ciebie (próba na 3 miejscach).

**1.4 Pomiar i plik do weryfikacji** (checkpoint: weryfikacja)
- Uruchamiasz pełny pomiar poleceniem, które przygotuję. Sprawdzam kompletność wyniku.
- Wynik: `data/pomiar/<data>/do-weryfikacji.csv`. Każde miejsce w jednym wierszu z kolumnami:
  - godziny Google i godziny OSM na 7 dni,
  - nazwa i adres znalezione przez Google (żeby wykryć złe dopasowanie),
  - puste kolumny dla ciebie: `rzeczywiste`, `źródło` (drzwi, strona, telefon), `uwagi`.
- Po wypełnieniu skrypt liczy zgodność Google i OSM według ustalonej tolerancji. Wynik: `data/pomiar/wyniki.md` z odsetkami i listą rozbieżności.

**1.5 Potok GTFS: GitHub Actions + Pages** (checkpoint: ustawienia GitHub)
- `pipeline/`:
  1. pobranie `warsaw.zip` z nagłówkami warunkowymi,
  2. SHA-256 oraz `feed_version` i `feed_end_date` z `feed_info.txt`,
  3. walidacja (wymagane pliki i kolumny, spójność identyfikatorów),
  4. przycięcie do dziś + 14 dni,
  5. kompresja,
  6. `manifest.json` z polami z PRD 6.4.
- Na Pages trafiają też `rules.json` i manifest.
- `data.yml`: cron codziennie o 3:00 UTC (4:00 czasu zimowego, 5:00 letniego) i ręczne uruchomienie. Przy błędzie walidacji albo rozbieżności reguł niedziel workflow kończy się błędem i nic nie publikuje.
- Testy przycinania i walidacji na małym sztucznym GTFS.
- Wynik: działający adres manifestu, raport rozmiaru paczki i sprawdzenie nagłówka `Access-Control-Allow-Origin` na plikach z Pages.

**1.6 Raport bramki 1** (checkpoint: BRAMKA 1)
- Wynik: `docs/raport-bramka-1.md` z trzema kryteriami bramki:
  - odsetek zgodności Google (i OSM dla porównania),
  - 5 kolejnych udanych uruchomień potoku (linki do uruchomień),
  - rozmiar paczki.
- Do tego wnioski z sekcji 13 (prośba o potwierdzenie godzin, sens planowania offline) i rekomendacja: przejść do etapu 2 albo nie.

## 3. Zapytania do Google Places w pomiarze i koszt

| Pozycja | Text Search (tylko ID) | Place Details (Enterprise) |
|---|---|---|
| Próba na 3 miejscach | 3 | 3 |
| Pełny pomiar, 53 miejsca | 53 | 53 |
| Poprawki złych dopasowań (zakładam ok. 1/4) | 14 | 14 |
| **Razem** | **ok. 70** | **ok. 70** |

- **Koszt: 0 zł.**
  - Place Details Enterprise ma 1000 darmowych zdarzeń miesięcznie; zużyjemy ok. 7%.
  - Text Search w wariancie tylko z ID jest według mojej wiedzy bezpłatny bez limitu. Potwierdzę w cenniku przy 1.3.
- **Najgorszy przypadek**, gdyby nic nie mieściło się w darmowych progach (ok. 20 USD za 1000 Details i 32 USD za 1000 Text Search Pro, kurs ok. 4 zł): ok. 15 zł.
- Zapytania Overpass (OSM): 1–3, bezpłatne.
- Bezpiecznik: dzienne limity (quota) ustawione przez ciebie w Google Cloud Console (podam wartości) oraz limit 150 zapytań w skrypcie.

## 4. Czego potrzebuję od ciebie i kiedy

| Kiedy | Co |
|---|---|
| Teraz (CP 1.1) | Decyzja w sprawie adresu e-mail w commitach (sekcja 5). |
| CP 1.3 | 1) Projekt w Google Cloud z kontem rozliczeniowym (wymaga karty). 2) Włączone Places API (New). 3) Klucz API ograniczony tylko do Places API (New). 4) Dzienne limity zapytań i alert budżetu 50 zł. 5) Klucz zapisany w Pęku kluczy. Przygotuję dokładne kroki i polecenie zapisu; ja klucza nie dotykam. 6) Uruchomienie próby na 3 miejscach moim poleceniem. |
| Po CP 1.3 | Uruchomienie pełnego pomiaru (jedno polecenie). |
| CP 1.5 | W ustawieniach repozytorium: Pages → Source: GitHub Actions. Actions włączone z uprawnieniem do zapisu Pages. Dokładne kroki podam na checkpoincie. |
| Między 1.5 a 1.4, kilka dni | Weryfikacja 53 miejsc: drzwi, strona, telefon. Najlepiej w tym samym tygodniu co pomiar, bo Google podaje godziny na 7 dni od daty zapytania. |
| CP 1.6 | Decyzja na bramce. |

## 5. Ryzyka

| Ryzyko | Mitygacja |
|---|---|
| Pomiar w grudniu obejmie dni nietypowe (niedziela handlowa 20.12, przedświąteczne godziny) | Dobry test pola `specialDays`. Weryfikacja musi dotyczyć konkretnych dni z 7-dniowego okna pomiaru, nie godzin „na co dzień”. Rozbieżności z dni nietypowych raportuję osobno. |
| Google dopasuje zły obiekt (sieciówki, kilka placówek pod jednym adresem: Wałbrzyska 11, Puławska 30; ogólne nazwy „Apteka”, „Szewc/Kaletnik”) | Nazwa i adres z Google w pliku weryfikacji; ponowne zapytanie dla poprawionych wierszy. |
| Wynik „zgodne” zależy od definicji | Ustalone przed pomiarem: ±15 min w każdym z 7 dni (decyzja 2). |
| Warunki Google nie pozwalają trwale przechowywać godzin | Surowe dane tylko w `data/` (poza repozytorium), usuwane po raporcie. W raporcie tylko zagregowane wyniki. |
| Repozytorium jest publiczne | Klucz tylko w Pęku kluczy, `data/` w `.gitignore`. Przed każdym commitem sprawdzam, czy nie trafiają do niego dane z `data/`. Adres e-mail autora commitów jest publiczny: do ustalenia na CP 1.1. |
| GitHub opóźnia albo pomija uruchomienia z crona; po 60 dniach bez aktywności w repo wyłącza harmonogram | Ręczne uruchomienie jako zapas. Bramka liczy 5 udanych dni, nie punktualność. Wyłączenie po 60 dniach zostaje do monitorowania w etapie 2. |
| Publiczne publikowanie przetworzonego GTFS ZTM | Warunki ZTM i atrybucja z `attributions.txt` dołączone do paczki. Sprawdzę warunki w 1.5. |
| Rozmiar paczki zależy od formatu | Decyzja 1: mierzymy przycięty GTFS; format binarny w 2.5 będzie raczej mniejszy. |
| Lista niedziel handlowych 2027 | Wyliczam z reguły (31.01, 21.03, 25.04, 27.06, 29.08, 5.12, 12.12, 19.12) i porównam ze źródłem z PRD w 1.2. |

## 6. Decyzje (CP 1.1, 2026-12-13)

1. **Format paczki w etapie 1:** przycięty GTFS (tylko potrzebne pliki i kolumny), skompresowany. Format binarny pod RAPTOR (algorytm wyszukiwania połączeń w rozkładzie) w zadaniu 2.5.
2. **Zgodność godzin:** miejsce jest zgodne, gdy w każdym z 7 dni otwarcie i zamknięcie różnią się od rzeczywistości najwyżej o 15 min. Brak godzin w źródle oznacza niezgodność.
3. **Święta:** własna implementacja w `rules.json`, bez biblioteki `poland-public-holidays`.
4. **Zakres potoku w 1.5:** GTFS + `rules.json` + manifest. Indeks POI z Overpass w etapie 2; manifest dostaje pole `poi: null`.
5. **Kod open source,** repo zostaje publiczne. Transitous jest dostępny jako weryfikacja ZTM (PRD 11).
6. **Pomiar teraz,** w grudniu (po zadaniu 1.3).
7. **Próbka:** 53 miejsca w `data/probka.csv`: 30 z pierwszej listy i 23 sprawunkowe (apteki, spożywcze, punkty usługowe). Teatry i kino: liczą się godziny kasy.
