# Planer sprawunków — zasady pracy

## Kontekst
- Specyfikacja: docs/PRD.md. Etapy i bramki: sekcja 13.
- Mapa zadań i postęp: docs/STATUS.md. Aktualizuj po każdym zadaniu.
- BIEŻĄCY ETAP: 1. Pracuj tylko nad zadaniami tego etapu.

## Zasady
- Rdzeń w TypeScript, bez zależności od DOM i zegara systemowego (czas jako parametr).
- Każda zmiana logiki ma test. Scenariusze A i B z sekcji 12 PRD to testy akceptacyjne.
- Małe kroki: testy zielone przed każdym commitem.
- Decyzja spoza PRD: zatrzymaj się i zapytaj.
- Nowa zależność npm: uzasadnij w jednym zdaniu.
- Klucze i certyfikat są w Pęku kluczy macOS. Nie czytaj ich, nie wypisuj i nie uruchamiaj poleceń, które ich używają (pomiar, podpisywanie): przygotuj polecenie, a ja uruchomię je sam. Skrypty nigdy nie wypisują kluczy.
- Folder data/ jest prywatny i nie trafia do repozytorium.
- Komunikacja i komentarze po polsku; skróty rozwijaj przy pierwszym użyciu.

## Protokół checkpointów i modeli
1. Przed rozpoczęciem zadania sprawdź kolumnę Model w STATUS.md.
   Jeśli różni się od modelu, na którym działasz, nie zaczynaj pracy. Wypisz:
   === ZMIANA MODELU ===
   Następne zadanie: <numer i nazwa>
   Wymagany model: <model>. Wpisz /model, wybierz go i napisz „dalej”.
2. Gdy zadanie ma checkpoint, po jego wykonaniu zatrzymaj się i wypisz:
   === CHECKPOINT <numer> ===
   Zrobione: <2–4 punkty>
   Twoja akcja: <dokładnie co mam zrobić lub sprawdzić, krok po kroku>
   Odpowiedz: „ok” albo uwagi.
   Nie przechodź dalej bez mojej odpowiedzi.
3. Po każdym zadaniu zaktualizuj STATUS.md (status, data, jedno zdanie notatki) i zrób commit.
4. Gdy ten sam błąd nie ustępuje po 2 podejściach, zatrzymaj się checkpointem
   i zaproponuj zmianę modelu na Fable 5.2.
5. Na bramce etapu przygotuj raport: kryteria z sekcji 13 PRD, wyniki, rekomendacja.
