# PRD — planer sprawunków 0–72 h

Dec 12, 2026 · @Alek

Aplikacja zamienia inbox spraw na konkretne sloty w ruchomym oknie 72 h, liczy plan na urządzeniu i kosztuje użytkownika 0 zł w typowym użyciu. Płatne API są wywoływane tylko punktowo, w limicie 50 zł/mies.

## Założenia

Przyjęte bez dodatkowych pytań; każde można zmienić bez przebudowy architektury.

- **Użytkownik:** jedna osoba, wolny zawód lub praca zdalna, Warszawa. Interfejs po polsku.
- **Platforma MVP:** PWA działająca w Safari na iOS i w przeglądarce na komputerze. Bez konta i bez backendu z danymi użytkownika; dane w IndexedDB.
- **Horyzont:** ruchome okno „dziś + 2 dni”, przeliczane przy każdym otwarciu aplikacji.
- **Tryby transportu w MVP:** pieszo, komunikacja miejska ZTM (autobus, tramwaj, metro, SKM, pociąg w taryfie ZTM), własny samochód, własny rower. Rower miejski i hulajnogi — później.
- **Start i koniec dnia:** domyślnie adres domowy; opcjonalnie bieżąca lokalizacja w chwili planowania.
- **Kalendarz:** import tylko do odczytu; aplikacja nie zapisuje wydarzeń do zewnętrznego kalendarza w MVP.
- **Re-planowanie:** na żądanie albo po otwarciu aplikacji; bez śledzenia lokalizacji w tle w MVP.
- **Koszt:** cel 0 zł/mies.; twardy limit 50 zł/mies. pilnowany licznikiem w aplikacji. Jedyny element infrastruktury to darmowe zadanie cykliczne publikujące przetworzone dane jako pliki statyczne.

## 1. Problem, Jobs-to-be-Done, persona

Planowanie spraw na najbliższe dni zajmuje dziś kilka aplikacji naraz: mapy do czasu dojazdu, wyszukiwarkę do godzin otwarcia i kalendarz do wolnych okien. Wynik i tak bywa błędny, bo nikt nie liczy tego łącznie.

**Problem.** Użytkownik wie, *co* chce załatwić, ale nie wie, *kiedy* i *w jakiej kolejności* da się to zmieścić. Ograniczenia są cztery: godziny otwarcia zależne od typu dnia, czas przejazdu zależny od pory dnia i środka transportu, czas pobytu na miejscu oraz własna dostępność (praca, spotkania, sztywne pory).

**Jobs-to-be-Done**

1. Gdy przypomnę sobie sprawę do załatwienia, chcę ją wrzucić w 5 sekund, żeby o niej nie myśleć.
2. Gdy mam przerwę w pracy, chcę wiedzieć, co realnie zmieszczę w tych 45 minutach, łącznie z dojściem.
3. Gdy planuję popołudnie lub weekend, chcę gotowej kolejności i godzin z zapasem, żeby nie odbić się od zamkniętych drzwi.
4. Gdy coś się przesunie, chcę w 2 tapnięciach zobaczyć nowy plan i to, co spada na jutro.

**Persona: Kasia, 34 lata, UX designerka na B2B, pracuje zdalnie z Mokotowa**

| Cecha | Wartość |
| --- | --- |
| Praca | Pn–pt ok. 9:00–17:00, 2–4 spotkania online dziennie, przerwy elastyczne |
| Transport | Pieszo i ZTM na co dzień, samochód do dużych zakupów, rower od kwietnia do października |
| Sprawy | 3–8 tygodniowo: paczki, apteka, urzędy, serwis, zakupy wielkogabarytowe, spotkania |
| Frustracje | Zamknięty punkt po dojeździe, niedziela niehandlowa odkryta za późno, przerwa zjedzona przez dojazd |
| Sukces | Otwiera aplikację rano, akceptuje plan dnia w mniej niż 30 s |

## 2. Non-goals

Aplikacja świadomie nie robi niczego poza horyzontem 72 h i poza planowaniem wyjść.

- **Kalendarz długoterminowy.** Brak widoku tygodnia i miesiąca, brak wydarzeń cyklicznych tworzonych w aplikacji.
- **Pełny menedżer zadań.** Brak projektów, podzadań, tagów i terminów odległych o więcej niż 72 h. Inbox trzyma sprawy bez daty, ale planuje je tylko w oknie 72 h.
- **Nawigacja zakręt po zakręcie.** Aplikacja podaje plan i odcinki; prowadzenie przekazuje do Map Apple, Google Maps lub Jakdojade przez link.
- **Rezerwacje i płatności.** Brak umawiania wizyt, kupowania biletów ZTM i parkowania.
- **Funkcje społeczne.** Plan można wysłać komuś jako obrazek z podsumowaniem (US-16), ale nie ma współdzielenia na żywo, planowania dla wielu osób ani zapraszania.
- **Ruch w czasie rzeczywistym w MVP.** Bez live traffic dla auta i bez GTFS-Realtime dla ZTM; opóźnienia pokrywają bufory.
- **Konto i synchronizacja w MVP.** Dane żyją na jednym urządzeniu; synchronizacja to temat wersji iOS.
- **Rynki poza Warszawą w MVP.** Architektura nie blokuje innych miast, ale dane i reguły są przygotowane tylko dla Warszawy.

## 3. Model danych

Sześć głównych encji i dwa rekordy korekt, wszystkie przechowywane lokalnie w IndexedDB. Typy w TypeScript, bo ten sam moduł ma później trafić do aplikacji iOS (sekcja 6).

```ts
type Minutes = number;            // czas trwania w minutach
type ISODateTime = string;        // 2026-12-15T12:30:00+01:00

interface Task {                  // Zadanie (sprawa z inboxu)
  id: string;
  title: string;                  // "Odebrać paczkę"
  status: 'inbox' | 'planned' | 'done' | 'deferred' | 'dropped';
  target:                         // miejsce konkretne albo kategoria
    | { kind: 'place'; placeId: string }
    | { kind: 'category'; category: string; maxDetour: Minutes }; // "pharmacy", max 10 min nadłożenia
  duration: Minutes;              // czas na miejscu, domyślny z kategorii
  window?: { notBefore?: ISODateTime; notAfter?: ISODateTime }; // twarde okno użytkownika
  fixedStart?: ISODateTime;       // spotkanie o stałej porze
  priority: 1 | 2 | 3;            // 1 = musi być dziś
  dependsOn?: string[];           // np. bankomat przed targiem
  modeConstraint?: 'car' | 'no-car'; // "duży zakup, tylko autem"
  flexibility: 'fixed' | 'movable' | 'optional';
  pinnedDate?: string;            // dzień wybrany przez użytkownika (US-17); planer szuka slotu tylko w nim
  private?: boolean;              // na obrazku do udostępnienia: „zajęte” albo pominięte
  createdAt: ISODateTime;
}

interface Place {                 // Miejsce
  id: string;
  name: string;
  lat: number; lon: number;
  source: 'osm' | 'google' | 'user';
  sourceRef?: string;             // id OSM lub place_id Google
  openingHours?: string;          // składnia OSM opening_hours
  hoursConfidence: 'verified' | 'source' | 'stale' | 'unknown';
  hoursCheckedAt?: ISODateTime;
  userOverride?: string;          // korekta użytkownika ma pierwszeństwo
  typicalDuration?: Minutes;      // uczone z historii wizyt
  parking: 'easy' | 'hard' | 'none' | 'unknown';
  lastEntryOffset?: Minutes;      // "ostatnie wejście 30 min przed zamknięciem"
  appointmentOnly?: boolean;
}

interface DayType {               // Typ dnia, wyliczany lokalnie
  date: string;                   // 2026-12-13
  kind: 'workday' | 'saturday' | 'sunday-trading' | 'sunday-closed' | 'holiday' | 'user-off';
  holidayName?: string;
  ruleVersion: string;            // wersja reguł świąt i niedziel handlowych
  confidence: 'rule' | 'override';
}

interface AvailabilityTemplate {  // Szablon dostępności per typ dnia
  appliesTo: DayType['kind'][];
  blocks: Array<{
    start: string; end: string;   // "09:00"–"17:00"
    kind: 'work' | 'free' | 'unavailable';
    breaks?: { maxLength: Minutes; between: [string, string]; count: number }; // przerwa w pracy
  }>;
  dayStart: string; dayEnd: string;            // "08:00", "22:00"
  homeBy?: string;                             // "21:30"
}

interface TravelLeg {             // Odcinek podróży
  from: string; to: string;       // id miejsc lub 'home'
  mode: 'walk' | 'transit' | 'car' | 'bike';
  departAt: ISODateTime;
  duration: Minutes;
  uncertainty: Minutes;           // rozrzut, z którego liczony jest bufor
  source: 'estimate' | 'gtfs-local' | 'remote';
  vehicleAfter?: { kind: 'car' | 'bike'; at: string }; // gdzie zostaje pojazd
  parkingSearch?: Minutes;
}

interface Plan {                  // Plan na jeden dzień
  date: string;
  stops: Array<{ taskId: string; placeId: string; arrive: ISODateTime; leave: ISODateTime; slack: Minutes }>;
  legs: TravelLeg[];
  deferred: Array<{ taskId: string; reason: string; suggestedDate?: string }>;
  score: number;
  explanation: string[];          // zdania "dlaczego ten slot"
  computedAt: ISODateTime;
  dataVersions: { gtfs: string; rules: string; osm: string };
}
```

Domyślne czasy pobytu według kategorii (do nadpisania w ustawieniach): paczkomat 3 min, poczta 15 min, apteka 7 min, sklep spożywczy 20 min, urząd 45 min, sklep meblowy 90 min. Z historii wizyt aplikacja uczy się typowego czasu dla konkretnego miejsca.

Korekty czasów przejazdu i pochodzenie zadania przechowywane są jako osobne rekordy:

```ts
interface TravelOverride {        // Korekta czasu odcinka przez użytkownika
  from: string; to: string;       // id miejsc lub 'home'
  mode: TravelLeg['mode'];
  hourFrom: number; hourTo: number; // np. 16–18; okno ±1 h od odjazdu
  dayKinds?: DayType['kind'][];   // np. tylko dni robocze
  duration: Minutes;              // wartość podana przez użytkownika
  scope: 'always' | 'today';
  expiresAt?: ISODateTime;        // dla 'today'
}

interface UserSpeeds {            // Osobiste prędkości dla poziomu 1
  walkMetersPerMin: number;       // domyślnie 80
  bikeKmh: number;                // domyślnie 15
}

// Task dostaje pole pochodzenia:
//   origin: 'typed' | 'paste' | 'reminders';
//   originTitle?: string;        // oryginalny tytuł do odhaczenia w Przypomnieniach
```

## 4. User stories z kryteriami akceptacji

Siedemnaście historii pokrywa MVP. Każde kryterium da się sprawdzić testem automatycznym albo stoperem.

**US-01 Szybkie dodanie do inboxu.** Jako użytkownik chcę wpisać sprawę jednym zdaniem, żeby jej nie zapomnieć.

- Given otwarta aplikacja, When wpiszę „apteka” i zatwierdzę, Then powstaje zadanie z kategorią pharmacy, czasem 7 min i statusem inbox w mniej niż 5 s od otwarcia.
- Given wpis „kawa z Olą Powiśle jutro 18:30 1h”, When zatwierdzę, Then parser ustawia fixedStart na jutro 18:30, duration 60 min i proponuje miejsce do potwierdzenia.
- Given brak sieci, When dodam zadanie, Then zapisuje się lokalnie, a wyszukanie miejsca rusza po odzyskaniu sieci.

**US-02 Rozpoznanie typu dnia.** Jako użytkownik chcę, żeby aplikacja sama wiedziała, które dni są niehandlowe i świąteczne.

- Given data 2027-01-10 (niedziela niehandlowa), When otwieram widok 72 h, Then dzień ma etykietę „niedziela niehandlowa”, a sklepy bez wyjątku ustawowego są oznaczone jako zamknięte.
- Given data 2026-12-13 (niedziela handlowa), Then dzień ma etykietę „niedziela handlowa”.
- Given ustawiony urlop na środę, Then środa używa szablonu dnia wolnego, nie roboczego.

**US-03 Szablony dostępności.** Jako użytkownik chcę raz ustawić godziny pracy i przerwy dla dni roboczych oraz osobno dla weekendu.

- Given szablon pn–pt 9–17 z przerwą max 45 min między 12:30 a 14:30, When planuję wtorek, Then żaden przystanek w godzinach 9–17 nie wychodzi poza okno przerwy i całe wyjście z dojazdami trwa najwyżej 45 min.
- Given jednorazowy wyjątek „jutro kończę o 15:00”, Then dotyczy tylko jutra.

**US-04 Import kalendarza.** Jako użytkownik chcę, żeby spotkania z mojego kalendarza blokowały czas.

- Given podpięty URL ICS, When otwieram aplikację, Then wydarzenia z 72 h są twardymi blokadami, odświeżanymi przy każdym otwarciu i najwyżej raz na 15 min.
- Given wydarzenie z lokalizacją fizyczną, Then aplikacja liczy dojazd do niego jak do przystanku stałego.

**US-05 Propozycja planu.** Jako użytkownik chcę dostać gotowy plan dnia z godzinami.

- Given inbox z 5 zadaniami, When stuknę „Zaplanuj”, Then plan na 72 h pojawia się w mniej niż 2 s na iPhonie z ostatnich 4 lat.
- Then każdy przystanek ma godzinę przyjazdu, wyjazdu, zapas w minutach i środek transportu.
- Then żaden przystanek nie wypada poza godziny otwarcia z uwzględnieniem ostatniego wejścia.

**US-06 Wyjaśnienie sugestii.** Jako użytkownik chcę wiedzieć, dlaczego slot jest taki, a nie inny.

- Given zaplanowany przystanek, When go otworzę, Then widzę 1–3 zdania, np. „Poczta przed sklepem, bo zamyka o 20:00; zapas 25 min”.
- Given zadanie przeniesione na kolejny dzień, Then widzę konkretny powód: konflikt godzin, brak okna albo limit przerwy.

**US-07 Alternatywy.** Jako użytkownik chcę zobaczyć inny wariant, gdy pierwszy mi nie pasuje.

- When stuknę „Inny wariant”, Then dostaję plan różniący się kolejnością, dniem albo środkiem transportu co najmniej jednego przystanku, z różnicą wyniku w procentach.

**US-08 Zadanie kategorią.** Jako użytkownik chcę wpisać „dowolna apteka po drodze”.

- Given zadanie z kategorią pharmacy i maxDetour 10 min, When planuję, Then algorytm wybiera aptekę otwartą w danym slocie, która dokłada najmniej czasu do trasy, i pokazuje ją z nazwy.

**US-09 Stan pojazdu.** Jako użytkownik chcę, żeby plan pamiętał, gdzie zostawiłem auto.

- Given odcinek autem do sklepu, When następny przystanek jest pieszo, Then plan zawiera powrót do auta albo odwiezienie auta do domu, i nigdy nie zakłada auta w miejscu, gdzie go nie ma.
- Given miejsce z parking: 'hard', Then odcinek autem dolicza 10 min szukania miejsca i dojście od parkingu.

**US-10 Re-planowanie.** Jako użytkownik chcę szybko przeliczyć plan, gdy coś się przesunie.

- Given spotkanie przedłużone o 60 min, When stuknę „Przelicz od teraz”, Then nowy plan pokazuje zmiany w stosunku do poprzedniego (przesunięte, przeniesione na jutro) w mniej niż 2 s.
- Given przystanek odhaczony jako zrobiony, Then czas pobytu zasila typicalDuration miejsca.

**US-11 Korekta godzin otwarcia.** Jako użytkownik chcę poprawić błędne godziny.

- Given miejsce z godzinami ze źródła, When wpiszę inne godziny, Then userOverride ma pierwszeństwo, a hoursConfidence = verified.
- Given miejsce, którego godzin nikt nie sprawdzał od ponad 90 dni, Then plan pokazuje ikonę niepewności i proponuje telefon lub stronę miejsca.

**US-12 Aktualność danych bez obsługi.** Jako użytkownik nie chcę nic ręcznie aktualizować.

- Given nowa wersja rozkładu w manifeście, When otwieram aplikację z siecią, Then aplikacja pobiera ją w tle i przełącza plan na nową wersję bez mojej akcji.
- Given rozkład w pamięci wygasa za mniej niż 3 dni i nie ma nowszego, Then plan pokazuje ostrzeżenie, a czasy ZTM oznacza jako szacunek.

**US-13 Wklejenie listy.** Jako użytkownik chcę wkleić listę z notatek, gdzie każdy wiersz to osobna sprawa.

- Given w schowku 6 wierszy tekstu, When wkleję je w pole inboxu, Then widzę podgląd 6 zadań, każde przeparsowane jak w US-01, i jednym dotknięciem „Dodaj wszystkie” zapisuję całość.
- Then puste wiersze są pomijane, a znaczniki list („- ”, „• ”, „1. ”, „\[ \] ”) usuwane z tytułów.
- Given wiersz identyczny (po normalizacji wielkości liter i spacji) z zadaniem już w inboxie, Then podgląd oznacza go jako duplikat i domyślnie odznacza.
- Given lista do 50 wierszy, Then podgląd pojawia się w mniej niż 1 s.

**US-14 Korekta czasu dojazdu.** Jako użytkownik chcę poprawić czas odcinka, który aplikacja liczy źle.

- Given odcinek dom → poczta pieszo wyliczony na 13 min, When ustawię 18 min i wybiorę „zawsze”, Then korekta zapisuje się dla tej pary miejsc, trybu i godzin ±1 h od odjazdu, a plan przelicza się w mniej niż 2 s.
- Given wybór „tylko dziś”, Then korekta obowiązuje do północy i nie wpływa na kolejne dni.
- Then korekta użytkownika ma pierwszeństwo przed każdym poziomem wyroczni (sekcja 6.1); odcinek pokazuje ikonę „poprawione przez ciebie”.
- Given ustawienie osobistego tempa marszu (np. 70 m/min) lub prędkości roweru, Then wszystkie szacunki poziomu 1 dla tego trybu się zmieniają.

**US-15 Import z Apple Reminders.** Jako użytkownik chcę przenieść sprawy z listy w Przypomnieniach do inboxu.

- Given zainstalowany skrót „Planer: importuj” (dostarczany jako link iCloud do skrótu) i lista „Sprawy” w Przypomnieniach, When go uruchomię, Then skrót kopiuje do schowka niezakończone przypomnienia, jedno na wiersz, z terminem w formacie „tytuł | 2026-12-15 18:00”, a aplikacja przy następnym otwarciu proponuje „Wklej 4 sprawy z Przypomnień” i dalej działa jak US-13.
- Then termin przypomnienia staje się oknem notAfter zadania.
- Given zadanie z Przypomnień oznaczone w aplikacji jako zrobione, When stuknę „Oznacz też w Przypomnieniach”, Then aplikacja otwiera skrót „Planer: zrobione” przez link shortcuts://run-shortcut z tytułem jako tekstem wejściowym.

**US-16 Udostępnienie planu jako obrazek.** Jako użytkownik chcę wysłać komuś podsumowanie planu dnia, żeby wiedział, kiedy jestem dostępny albo kiedy się spotkamy.

- Given zaakceptowany plan na dzień, When stuknę „Udostępnij”, Then aplikacja w mniej niż 1 s tworzy obrazek PNG (szerokość 1080 px) i otwiera systemowy arkusz udostępniania (np. Wiadomości, WhatsApp, Messenger).
- Then obrazek zawiera: dzień, datę i typ dnia; listę przystanków z godzinami przyjazdu i wyjazdu, nazwą miejsca i ikoną środka transportu; godzinę powrotu; dyskretną stopkę z nazwą aplikacji.
- Then obrazek domyślnie nie zawiera adresu domu ani współrzędnych; odcinki z domu i do domu są opisane jako „dom”.
- Given zadanie oznaczone jako prywatne, Then na obrazku jest pokazane jako „zajęte” z samymi godzinami albo pominięte, zależnie od ustawienia.
- Given wybór zakresu, When wybiorę „tylko ten wypad” zamiast „cały dzień”, Then obrazek obejmuje tylko wybrane przystanki.
- Given drugi przycisk „Kopiuj jako tekst”, Then do schowka trafia ta sama treść w kilku wierszach tekstu, do wklejenia w komunikatorze.
- Then obrazek powstaje w całości na urządzeniu; nic nie jest wysyłane na serwer.

**US-17 Układanie spraw na dni.** Jako użytkownik chcę wybrać jedną lub kilka spraw i przenieść je na wybrany dzień, przeciągając je z kolumny spraw do kolumny dnia.

- Given tablica z kolumną „Sprawy” i kolumnami trzech dni, When przeciągnę sprawę na „Jutro”, Then sprawa zostaje przypięta do jutra i w mniej niż 500 ms pojawia się w kolumnie z proponowaną godziną.
- Given trzy zaznaczone sprawy (długie przytrzymanie włącza tryb zaznaczania), When przeciągnę jedną z nich, Then przenoszą się wszystkie trzy, a w trakcie przeciągania widać stos z licznikiem „3”.
- Given zaznaczone sprawy, When stuknę „Przenieś na…” i wybiorę dzień, Then efekt jest taki sam jak przy przeciągnięciu (wariant bez przeciągania, obsługiwany jedną ręką).
- Then karta po upuszczeniu ma kolor stanu: zielony (mieści się, zapas co najmniej 15 min), żółty (mieści się, zapas poniżej 15 min), czerwony (nie mieści się) z jednym zdaniem powodu, np. „Niedziela niehandlowa: sklep zamknięty”.
- Given czerwona karta, Then planer nie przenosi jej sam na inny dzień; proponuje najbliższy dzień, w którym się mieści, do wybrania jednym dotknięciem.
- Given sprawa w kolumnie dnia, When przeciągnę ją na inny dzień albo z powrotem do „Spraw”, Then przypięcie zmienia się albo znika.
- Then każda operacja ma „Cofnij” w powiadomieniu na dole ekranu przez 5 s.
- Given sprawy bez przypiętego dnia, When stuknę „Zaplanuj”, Then planer rozkłada je automatycznie, a sprawy przypięte zostają w swoich dniach.

## 5. Algorytm planowania

Formalnie to nie czysty TSPTW, tylko wielodniowy problem orienteeringu z oknami czasowymi (TOPTW) i czasami przejazdu zależnymi od pory dnia. Nie każde zadanie musi się zmieścić, a każdy „wypad” w ciągu 72 h jest osobną trasą. Przy skali 3–15 zadań wystarczy heurystyka z dokładnym przeglądem małych tras, liczona w Web Workerze w mniej niż 2 s.

### Wejście i wyjście

- **Wejście:** zadania z inboxu, kandydaci na miejsca (dla zadań-kategorii do 5 najbliższych), typy dni, szablony dostępności, wydarzenia z kalendarza, wyrocznia czasu przejazdu (sekcja 6), pozycja startowa i stan pojazdów.
- **Wyjście:** plan na każdy z 3 dni (przystanki z godzinami i zapasem, odcinki ze środkiem transportu), lista przeniesionych zadań z powodem, 1–2 warianty alternatywne, zdania wyjaśnień.

### Ograniczenia twarde

1. Przyjazd nie wcześniej niż otwarcie, nie później niż zamknięcie minus ostatnie wejście; wyjście nie później niż zamknięcie.
2. Okna zadania (notBefore, notAfter), stałe godziny (fixedStart) i zależności (dependsOn).
3. Dostępność: w bloku pracy tylko wypady z domu mieszczące się w oknie przerwy i w jej limicie (np. 45 min od wyjścia do powrotu); poza pracą od dayStart do dayEnd i do homeBy.
4. Wydarzenia z kalendarza nienaruszalne, z dojazdem, gdy mają lokalizację.
5. Stan pojazdu: auto lub rower jest tam, gdzie je zostawiono; trasa autem kończy się z autem w domu.
6. modeConstraint zadania (np. tylko autem). Dzień przypięty przez użytkownika (pinnedDate): zadanie trafia tylko do tego dnia, a gdy się nie mieści, planer go nie przenosi, tylko oznacza konflikt z powodem.

### Funkcja celu

Suma ważona czterech składników; wagi dobrane tak, by wyższy składnik praktycznie zawsze dominował nad niższym:

1. Zmaksymalizuj sumę wag zaplanowanych zadań: priorytet 1 = 100, 2 = 30, 3 = 10; zadanie z priorytetem 1 zaplanowane dzisiaj dostaje +50.
2. Zminimalizuj ryzyko: kara 5 pkt za każdą minutę, o którą zapas przystanku spada poniżej wymaganego bufora.
3. Zminimalizuj łączny czas w drodze i liczbę przesiadek (1 przesiadka = 4 min).
4. Wcześniej niż później: lekka kara 0,1 pkt za każdą godzinę przesunięcia zadania w głąb okna 72 h.

Wagi są parametrami w ustawieniach deweloperskich i będą strojone na danych z użycia (sekcja 10).

### Kroki

1. **Okna dnia.** Dla każdego dnia buduje wolne przedziały z typu dnia, szablonu i kalendarza. Każdy przedział to potencjalna trasa: „wypad w przerwie”, „popołudnie”, „weekendowa runda”.
2. **Macierz przejazdów.** Dla wszystkich par miejsc szybki szacunek w kubełkach godzinowych, osobno dla każdego trybu (sekcja 6, poziom 1). Przy 15 miejscach to 210 par × 4 tryby × ok. 14 godzin, około 12 tys. wartości liczonych w milisekundach.
3. **Tryb trasy.** W MVP każda trasa ma tryb główny: pieszo+ZTM, auto albo rower. W trasie autem dozwolone są krótkie przejścia pieszo (do 800 m) z powrotem do auta. To upraszcza maszynę stanów pojazdu bez utraty typowych scenariuszy.
4. **Wstawianie zachłanne.** Zadania sortowane po priorytecie i ciasnocie okna; każde wstawiane w miejsce o najmniejszym koszcie z kontrolą wykonalności przez zapas czasu w przód (forward time slack). Przy wstawianiu zadania-kategorii wybierany jest kandydat dokładający najmniej czasu.
5. **Dokładny przegląd małych tras.** Trasy do 7 przystanków są sprawdzane przez pełny przegląd kolejności z obcinaniem gałęzi niewykonalnych (7! = 5040 permutacji).
6. **Przeszukiwanie lokalne.** Przeniesienie zadania między trasami i dniami, zamiana, zmiana trybu trasy; budżet 300 ms.
7. **Doprecyzowanie.** Odcinki zwycięskiego planu liczone dokładnie (poziom 2: lokalny RAPTOR na GTFS dla ZTM; poziom 3 opcjonalnie zdalnie). Jeśli wykonalność się zmienia, kroki 4–6 wracają dla tej trasy.
8. **Warianty.** 1–2 alternatywy z karą za podobieństwo do planu głównego.

### Bufory

| Element | Bufor domyślny |
| --- | --- |
| Odcinek ZTM | 3 min + 2 min za każdą przesiadkę |
| Odcinek autem | 20% czasu przejazdu w szczycie (7–10 i 15–19 w dni robocze), 10% poza szczytem |
| Parkowanie | easy 3 min, hard 10 min, unknown 5 min, plus dojście od parkingu |
| Kolejka w punkcie | poczta i urząd +10 min w godzinach 15–18, pozostałe 0 |
| Godziny niepewne | +10 min zapasu przed zamknięciem dla hoursConfidence = stale lub unknown |

### Wyjaśnienia

Silnik zapisuje dla każdego przystanku ograniczenie, które było wiążące (zamknięcie, okno przerwy, zależność, stały punkt), i tworzy z niego zdanie według szablonu. Przykład: „Apteka w przerwie, bo jest 350 m od domu; wracasz o 13:58, 2 min przed końcem okna”.

## 6. Local-first, dane i koszty

Prawie wszystko da się liczyć lokalnie i za 0 zł. Czasy przejazdu mają trzy poziomy dokładności, a dane statyczne (rozkład ZTM, punkty z OSM, reguły dni) przygotowuje raz dziennie darmowe zadanie cykliczne i publikuje jako pliki statyczne. Płatne API służą do godzin otwarcia miejsc z planu i punktowej weryfikacji przejazdów, a ich darmowe progi z dużym zapasem pokrywają jednego użytkownika.

```text
Diagram: przepływ danych
GTFS ZTM (mkuran.pl, codziennie) ─┐
OSM przez Overpass (POI, co tydzień) ─┼─> GitHub Actions (cron 4:00, walidacja, przycięcie do 14 dni)
Reguły dni (święta, niedziele) ──┘            │
                                              v
                                   GitHub Pages (manifest.json, paczki binarne)
                                              │ przy otwarciu aplikacji
                                              v
Aplikacja PWA na telefonie: Cache danych -> Rdzeń planera (Web Worker, poziom 1 i 2) <-> IndexedDB
                                              │ tylko godziny i odcinki z planu
                                              v
                                   API zdalne: Google, openrouteservice, Photon
```

Źródła trafiają do aplikacji wyłącznie przez potok i pliki statyczne; jedyne zapytania z telefonu na żywo to opcjonalna weryfikacja odcinków planu.

### 6.1 Wyrocznia czasu przejazdu: trzy poziomy

| Poziom | Kiedy | Jak | Dokładność | Koszt |
| --- | --- | --- | --- | --- |
| 1. Szacunek lokalny | Macierz wszystkich par (krok 2 algorytmu) | Odległość w linii prostej × współczynnik krętości (pieszo 1,3, rower 1,25, auto 1,4); prędkości: pieszo 4,8 km/h, rower 15 km/h, auto z profilu godzinowego per typ dnia; ZTM: dojście do przystanku + połowa typowego odstępu + przejazd 20 km/h | ±25%, kalibrowane poziomem 3 | 0 zł, offline |
| 2. Precyzyjny lokalny | Odcinki zwycięskiego planu (krok 7) | ZTM: algorytm RAPTOR na przetworzonym GTFS w Web Workerze; pieszo i rower na razie jak poziom 1 | ZTM: zgodny z rozkładem, bez opóźnień | 0 zł, offline |
| 3. Weryfikacja zdalna | Opcjonalnie, dla planu na dziś i auta w szczycie | Auto, rower, pieszo: openrouteservice; auto z ruchem: Google Routes API; ZTM: opcjonalnie Transitous | Najlepsza dostępna | 0 zł w darmowych progach |

Współczynniki i profile prędkości to założenia startowe. Aplikacja zapisuje różnicę między poziomem 1 a 3 dla każdego zweryfikowanego odcinka i co tydzień poprawia współczynniki lokalnie. Korekta wpisana przez użytkownika (US-14) ma pierwszeństwo przed wszystkimi trzema poziomami.

**Samochód z ruchem drogowym.** Darmowych danych o ruchu w Warszawie nie ma, więc rekomendacja to model mieszany. Poziom 1 używa profilu godzinowego (np. mnożnik 1,6 w szczycie popołudniowym dni roboczych). Poziom 3 odpytuje Google Routes API tylko dla odcinków autem w planie na najbliższe 24 h. Dla odjazdów odległych w czasie Google opiera się na historycznym ruchu, co dobrze pasuje do horyzontu 72 h. Tryb z ruchem na żywo podnosi zapytanie do droższego SKU Pro; który dokładnie tryb (TRAFFIC\_AWARE czy TRAFFIC\_AWARE\_OPTIMAL) go wyzwala, trzeba sprawdzić w aktualnej dokumentacji ([trade-offs ruchu](https://developers.google.com/maps/documentation/routes/config_trade_offs), [RoutingPreference](https://developers.google.com/maps/ai/maps-experience-agent-tools/reference/rest/Shared.Types/RoutingPreference)).

**Transitous jako weryfikacja ZTM.** To darmowy, społecznościowy routing komunikacji na silniku MOTIS. Warunki: projekt open source i niekomercyjny, nagłówek z kontaktem, atrybucja źródeł; powyżej ok. 720 zapytań planowania na dobę trzeba uzgodnić użycie ([zasady](https://transitous.org/api/)). Jeśli kod aplikacji nie będzie otwarty, zostaje lokalny RAPTOR.

### 6.2 Miejsca i godziny otwarcia

Godziny otwarcia miejsc z planu pochodzą z Google Places, a wyszukiwanie miejsc i kategorii z lokalnego indeksu OpenStreetMap. Google podaje godziny na 7 dni naprzód łącznie z wyjątkami, co w całości pokrywa okno 72 h; OSM daje darmowe wyszukiwanie działające offline.

1. **Godziny: Google Places (główne źródło).** Aplikacja pobiera pole currentOpeningHours z Places API (New): godziny na najbliższe 7 dni od dziś z podpolem specialDays dla dni z wyjątkowymi godzinami ([referencja pola](https://chromium.googlesource.com/external/github.com/google/google-api-python-client/+/0bd6ab2a8cd052d0f62cc0de7ee8e99ff6558544/docs/dyn/places_v1.places.html)). Gdy go brak, używa regularOpeningHours. Oba pola należą do SKU Place Details Enterprise ([pola i SKU](https://developers.google.com/maps/documentation/places/web-service/place-details)) z darmowym progiem 1000 zdarzeń miesięcznie ([progi](https://developers.google.com/maps/billing-and-pricing/faq)). Zapytanie idzie tylko dla miejsc wybranych do planu, nie dla wszystkich kandydatów.
2. **Przechowywanie danych Google.** Warunki pozwalają trwale przechowywać place\_id, ale nie treści takie jak godziny ([warunki usług](https://cloud.google.com/archive/maps-platform/terms/maps-service-terms-20250604?hl=de)). Aplikacja trzyma więc trwale tylko place\_id, a godziny pobiera przy każdym planowaniu i używa ich wyłącznie w bieżącym planie. Dozwolony czas tymczasowego cache trzeba potwierdzić w aktualnych warunkach. Wyświetlane godziny mają atrybucję Google zgodnie z zasadami Places API.
3. **Indeks POI z OSM (lokalnie).** Zadanie cykliczne raz w tygodniu pobiera z Overpass punkty z kategorii używanych przez aplikację (sklepy, apteki, poczty, paczkomaty, urzędy, kawiarnie, serwisy) wraz z tagiem opening\_hours i publikuje kompaktowy plik. Zadania-kategorie („dowolna apteka po drodze”) wybierają kandydatów lokalnie; godziny z OSM służą tu tylko do wstępnego odsiewu, a wybrany kandydat dostaje godziny z Google.
4. **Dopasowanie OSM → Google.** Dla miejsca bez place\_id aplikacja wyszukuje je po nazwie i współrzędnych w tańszym wariancie zwracającym tylko identyfikator (Text Search Essentials, IDs Only; cena do sprawdzenia w cenniku) i zapisuje place\_id na stałe.
5. **Wyszukiwanie po nazwie.** Najpierw lokalny indeks, potem publiczna instancja Photon (wyszukiwanie w trakcie pisania na danych OSM; zasady fair use do zweryfikowania). Nominatim tylko do pojedynczych zapytań: limit 1 zapytania na sekundę dla całej aplikacji i zakaz autouzupełniania po stronie klienta ([zasady Nominatim](https://operations.osmfoundation.org/policies/nominatim/)).
6. **Godziny offline i awaryjne: OSM.** Bez sieci albo gdy Google nie zna miejsca, aplikacja używa tagu opening\_hours z OSM, parsowanego biblioteką [opening\_hours.js](https://www.npmjs.com/package/opening_hours) łącznie ze świętami (PH), i oznacza takie godziny jako mniej pewne. Niedziel niehandlowych składnia OSM nie opisuje, więc aplikacja dokłada własną warstwę: sklep bez wyjątku ustawowego jest w niedzielę niehandlową oznaczony jako „prawdopodobnie zamknięty”. Apteki, stacje paliw i inne kategorie z wyjątkami ustawowymi są z tej reguły wyłączone; ich lista pochodzi z pliku reguł (6.3).
7. **Baza osobista.** Korekty użytkownika, typowy czas wizyty i trudność parkowania to dane użytkownika, przechowywane bez ograniczeń i z pierwszeństwem przed każdym źródłem.

### 6.3 Kalendarz dni

Typ dnia liczy się lokalnie z pliku reguł rules.json, publikowanego przez to samo zadanie cykliczne.

- **Święta stałe** z listy dat oraz **ruchome** liczone od daty Wielkanocy (Poniedziałek Wielkanocny, Zielone Świątki, Boże Ciało). Wigilia jest dniem wolnym od 2025 roku; trzeba sprawdzić, czy wybrana biblioteka świąt (np. [poland-public-holidays](https://www.npmjs.com/package/poland-public-holidays)) ją uwzględnia.
- **Niedziele handlowe** z reguły ustawowej: ostatnia niedziela stycznia, kwietnia, czerwca i sierpnia, niedziela przed Wielkanocą oraz trzy niedziele przed Bożym Narodzeniem. Reguła daje 8 niedziel w 2026 roku, zgodnie z [opublikowaną listą](https://www.tvp.info/90851800/niedziele-handlowe-w-2026-roku-kiedy-najblizsza-w-styczniu) (25.01, 29.03, 26.04, 28.06, 30.08, 6.12, 13.12, 20.12). Test w potoku porównuje wynik reguły z listą dat na kolejny rok i blokuje publikację przy rozbieżności.
- **Zmiana przepisów** to nowa wersja rules.json; aplikacja pobiera ją jak każdą inną aktualizację, a plan zapisuje, z jaką wersją reguł był liczony.

### 6.4 Automatyczna aktualizacja rozkładów ZTM

Użytkownik niczego nie wgrywa. Rekomendowany wariant to darmowe zadanie cykliczne w GitHub Actions publikujące wynik na GitHub Pages.

1. **Źródło.** Publicznie dostępny feed GTFS dla Warszawy utrzymywany przez Mikołaja Kuranowskiego: [mkuran.pl/gtfs/warsaw.zip](https://mkuran.pl/gtfs), na warunkach ZTM Warszawa i z atrybucją z attributions.txt. Plan awaryjny: ten sam [otwarty skrypt WarsawGTFS](https://github.com/MKuranowski/WarsawGTFS) uruchamiany we własnym zadaniu, prosto na danych z serwera ZTM.
2. **Wykrywanie zmiany.** Codziennie o 4:00 warunkowe żądanie HTTP (If-None-Match / If-Modified-Since); przy zmianie porównanie sumy SHA-256 i pól feed\_version oraz feed\_end\_date z feed\_info.txt.
3. **Przetworzenie.** Walidacja, przycięcie do okna dziś + 14 dni, konwersja do kompaktowego binarnego formatu pod RAPTOR, kompresja.
4. **Publikacja.** Pliki i manifest.json z polami: wersja GTFS, ważność od–do, SHA-256, URL, wersja reguł, wersja indeksu POI. Limity GitHub Pages to 1 GB na opublikowaną stronę i miękki limit 100 GB transferu miesięcznie ([limity](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)), co z dużym zapasem wystarcza dla jednego użytkownika.
5. **Aplikacja.** Przy każdym otwarciu z siecią pobiera manifest (kilkaset bajtów), a przy nowej wersji pobiera paczkę w tle i przełącza się atomowo po weryfikacji sumy. Offline działa na ostatniej wersji; gdy jej ważność kończy się za mniej niż 3 dni, pokazuje ostrzeżenie (US-12).

Ten wariant rozwiązuje trzy problemy pobierania prosto w przeglądarce: prawdopodobny brak nagłówków CORS na serwerze źródłowym, rozmiar surowego GTFS i parsowanie na telefonie. Do sprawdzenia w pierwszym tygodniu: rozmiar paczki po przycięciu (cel: poniżej 10 MB po kompresji) oraz czy GitHub Pages zwraca nagłówek Access-Control-Allow-Origin dla plików binarnych.

### 6.5 Szacunek kosztów dla jednego użytkownika

Założenie: 40 planowań miesięcznie, 30 nowych miejsc, 100 odcinków autem weryfikowanych zdalnie.

| Usługa | Użycie / mies. | Darmowy próg | Koszt |
| --- | --- | --- | --- |
| GitHub Actions + Pages | 30 uruchomień, kilka MB | Pages: 1 GB, 100 GB transferu | 0 zł |
| openrouteservice | ok. 200 tras | 2000 tras i 500 macierzy na dobę ([plany](https://openrouteservice.org/plans/)) | 0 zł |
| Google Places, godziny (Enterprise) | ok. 200 (40 planowań × ok. 5 miejsc w planie) | 1000 / mies. | 0 zł |
| Google Routes z ruchem (Pro) | ok. 100 | 5000 / mies. dla SKU Pro | 0 zł |
| Photon, Overpass, Transitous | dziesiątki zapytań | fair use | 0 zł |

Koszt w typowym użyciu wynosi 0 zł. Zabezpieczenie: dzienne limity zapytań ustawione w Google Cloud Console oraz licznik w aplikacji, który wyłącza poziom 3 przy 80% progu. Google Maps Platform wymaga podpiętego konta rozliczeniowego z kartą nawet przy zerowym koszcie. Ceny i progi trzeba potwierdzić w [aktualnym cenniku](https://developers.google.com/maps/billing-and-pricing/pricing) przed startem.

### 6.6 Przechowywanie, prywatność, kopia

- **IndexedDB** dla wszystkich danych użytkownika; paczki danych statycznych w Cache Storage.
- **iOS:** dane PWA niezainstalowanej na ekranie początkowym mogą zostać usunięte po kilku dniach bez użycia. Onboarding musi więc prowadzić do instalacji na ekranie początkowym, a aplikacja robi automatyczną kopię JSON do pliku przy każdej zmianie szablonów i co tydzień.
- **Prywatność:** lokalizacja i plany nie opuszczają urządzenia, z wyjątkiem współrzędnych wysyłanych do API poziomu 3. Przełącznik „Tylko lokalnie” wyłącza poziom 3 i fallback Google.
- **Eksport i import** pełnego stanu jako jeden plik JSON.
  - **Udostępnianie:** obrazek planu powstaje lokalnie (w wersji web przez renderowanie do canvas i Web Share API z plikiem, do sprawdzenia w Safari na iOS; natywnie przez ImageRenderer i ShareLink w SwiftUI) i opuszcza urządzenie tylko przez systemowy arkusz udostępniania.

### 6.7 Kalendarz bez backendu

| Opcja | Działa w PWA | Uwagi |
| --- | --- | --- |
| Google Calendar API (OAuth w przeglądarce) | Tak | Darmowe, tylko dla kont Google |
| Import pliku .ics | Tak | Ręczny, jednorazowy; dobry jako awaryjny |
| Subskrypcja URL .ics (Google, iCloud) | Raczej nie | Serwery zwykle nie wysyłają nagłówków CORS; wymaga pośrednika |
| CalDAV iCloud | Nie | Brak CORS i wymagane hasło aplikacji |
| EventKit (iOS natywnie) | Dopiero w aplikacji iOS | Wszystkie kalendarze z telefonu, lokalnie, za 0 zł |

Rekomendacja dla MVP: Google Calendar API, jeśli użytkownik ma konto Google, plus import .ics. Pełna integracja przychodzi z EventKit w wersji iOS.

**Apple Reminders w MVP.** PWA nie ma dostępu do Przypomnień, więc mostem są Skróty iOS: skrót czyta niezakończone przypomnienia z wybranej listy i kopiuje je do schowka, a aplikacja wkleja je jak listę (US-13, US-15). Schowek zamiast przekazania danych w adresie URL, bo link otwarty ze skrótu może trafić do Safari, a Safari i PWA zainstalowana na ekranie początkowym nie dzielą pamięci ([źródło](https://www.tigren.com/?p=80784)). Odhaczanie w drugą stronę działa przez link shortcuts://run-shortcut; trzeba to sprawdzić na urządzeniu w pierwszym tygodniu. W aplikacji iOS skróty zastępuje EventKit z pełnym odczytem i zapisem.

### 6.8 Architektura pod przejście na iOS

- **Rdzeń** (model danych, reguły dni, RAPTOR, planer, wyjaśnienia) to czysty moduł TypeScript bez zależności od DOM, z testami na scenariuszach z tego dokumentu.
- **Pierwsza wersja iOS:** natywne SwiftUI z rdzeniem TypeScript uruchamianym w JavaScriptCore; EventKit, powiadomienia lokalne i lokalizacja natywnie. Etap pośredni z Capacitorem jest pomijany, bo jego UI i tak zostałoby wymienione (sekcja 13).
- **Docelowo:** rdzeń przepisany na Swift moduł po module i weryfikowany testami porównawczymi; JavaScriptCore znika albo zostaje tylko dla parsera godzin otwarcia.
- **Ograniczenia PWA na iOS, które ta ścieżka rozwiązuje:** powiadomienia web push działają tylko po instalacji na ekranie początkowym; brak synchronizacji i pobierania w tle; brak lokalizacji w tle; agresywne usuwanie danych ([zestawienie](https://firt.dev/notes/pwa-ios/)).

## 7. Kluczowe ekrany i przepływy

Aplikacja ma dwa główne ekrany: tablicę spraw i dni oraz widok dnia. Podstawowa ścieżka to: dodaj sprawę, przeciągnij ją na dzień (albo użyj „Zaplanuj”), zaakceptuj.

### Ekrany

1. **Onboarding (cel: poniżej 2 min).** Cztery kroki: adres domu, posiadane środki transportu (auto, rower), szablon pracy dla dni roboczych, instalacja na ekranie początkowym z wyjaśnieniem, że chroni to dane na iOS.
2. **Inbox.** Pole szybkiego dodawania zawsze na dole ekranu. Po wpisaniu parser pokazuje rozpoznane elementy jako edytowalne chipy: kategoria, czas pobytu, dzień, godzina, miejsce. Lista zadań z licznikiem; Przesunięcie w prawo = „dziś”, w lewo = „usuń”. Wklejenie wielu wierszy otwiera podgląd importu (US-13); przycisk „Z Przypomnień” uruchamia skrót importu (US-15).
3. **Widok 72 h.** Trzy dni przewijane w poziomie, każdy z etykietą typu dnia (np. „Wt · praca 9–17”, „Nd · niehandlowa”). Pionowa oś czasu: bloki pracy na szaro, wydarzenia z kalendarza, wolne okna jako przerywane ramki, wypady jako karty z przystankami. U góry przycisk „Zaplanuj” z liczbą niezaplanowanych zadań i przycisk „Udostępnij” dla wybranego dnia (US-16).
4. **Szczegóły wypadu (arkusz od dołu).** Lista przystanków z godzinami przyjazdu i wyjazdu, ikoną środka transportu i paskiem zapasu (czerwony poniżej 5 min). Pod spodem 1–3 zdania „dlaczego”. Przyciski: Akceptuj, Inny wariant, Przesuń na…, Otwórz trasę w Mapach. Dotknięcie odcinka otwiera korektę jego czasu z wyborem „tylko dziś” lub „zawsze” (US-14).
5. **Szczegóły miejsca.** Godziny na najbliższe 3 dni z plakietką pewności (zweryfikowane / ze źródła / nieaktualne / brak), edycja godzin, trudność parkowania, typowy czas wizyty, link do strony i telefonu, jeśli są.
6. **Szablony dostępności.** Jeden szablon na typ dnia: bloki (praca, wolne, niedostępne), reguła przerwy (maks. długość, okno, liczba), godzina „w domu do”, wyjątki jednorazowe i urlop.
7. **Ustawienia.** Domyślne czasy pobytu według kategorii, preferencje transportu (np. „pieszo do 1,5 km”), przełącznik „Tylko lokalnie”, licznik zapytań płatnych API, eksport i import danych, status wersji danych (rozkład, reguły, POI).

### Przepływy

- **Poranek:** otwarcie → widok dziś z gotowym planem (przeliczonym przy otwarciu) → Akceptuj. Cel: poniżej 30 s.
- **Nowa sprawa w trakcie dnia:** dodaj w inboxie → aplikacja proponuje slot w ciągu 2 s jako dymek „Zmieści się dziś o 18:10, dodać?” → Tak.
- **Coś się przesunęło:** widok dziś → „Przelicz od teraz” → arkusz z różnicami (przesunięte, przeniesione na jutro) → Akceptuj.
- **Złe godziny otwarcia:** przystanek → szczegóły miejsca → Edytuj godziny → plan przelicza się automatycznie.

### Tablica: układanie spraw na dni

Główny sposób pracy to tablica: kolumna spraw i kolumny trzech dni, między którymi przeciągasz karty (US-17). Automatyczne „Zaplanuj” zostaje dla spraw, których nie chcesz układać ręcznie.

- **Komputer i iPad:** cztery kolumny obok siebie: Sprawy, Dziś, Jutro, Pojutrze. Kolumny dni pokazują oś czasu z blokami pracy, wydarzeniami i zaplanowanymi wypadami.
- **iPhone:** kolumna spraw na pełnym ekranie. Po rozpoczęciu przeciągania u góry pojawiają się trzy pasy-cele (Dziś, Jutro, Pojutrze, z typem dnia). Szczegóły dnia jak dotychczas, przesunięciem w poziomie.
- **Podgląd przed upuszczeniem:** gdy karta jest nad dniem, pas pokazuje przewidywany kolor stanu (zielony, żółty, czerwony). Wymaga to przeliczenia jednego dnia w mniej niż 150 ms.
- **Zaznaczanie wielu:** długie przytrzymanie karty włącza tryb zaznaczania; przeciągnięcie jednej zaznaczonej karty przenosi cały stos.
- **Technicznie:** w wersji web biblioteka przeciągania oparta na Pointer Events z obsługą dotyku (np. dnd-kit), bo zachowanie standardowego przeciągania HTML5 przy dotyku w Safari na iPhonie trzeba sprawdzić osobno. W wersji natywnej modyfikatory draggable i dropDestination w SwiftUI.
- **Poza MVP:** upuszczenie karty na konkretną godzinę w osi dnia jako miękka preferencja („około 15:00”).

## 8. Edge case'y

Każdy przypadek ma zdefiniowane zachowanie; żaden nie kończy się cichym błędem ani pustym planem bez wyjaśnienia.

| Sytuacja | Zachowanie aplikacji |
| --- | --- |
| Żadne zadanie się nie mieści | Pusty plan z listą przyczyn per zadanie i propozycją: poluzuj okno, zmień środek transportu albo przenieś poza 72 h |
| Miejsce bez godzin otwarcia | Plan zakłada typowe godziny kategorii, oznacza przystanek ikoną niepewności i proponuje sprawdzenie (telefon, strona) |
| Godziny ze źródła nieaktualne od ponad 90 dni | Dodatkowe 10 min zapasu przed zamknięciem i plakietka „nieaktualne” |
| Niedziela niehandlowa, sklep bez znanego wyjątku | Sklep oznaczony jako prawdopodobnie zamknięty; zadanie przeniesione na najbliższy dzień otwarcia z wyjaśnieniem |
| Święto ruchome w oknie 72 h | Rozkład ZTM według kalendarza GTFS dla tej daty, godziny miejsc według reguły PH z OSM |
| Przerwa w pracy krótsza niż dojście + pobyt + powrót | Zadanie nie trafia do przerwy; aplikacja pokazuje, ile minut brakuje („potrzeba 52 min, masz 45”) |
| Auto zostawione pod sklepem, kolejny przystanek pieszo | Plan zawiera powrót do auta albo odwiezienie go do domu przed odcinkiem pieszym (US-09) |
| Zadanie „tylko autem”, auto niedostępne (np. zaznaczone jako w serwisie) | Zadanie przeniesione na dzień z dostępnym autem albo oznaczone jako niewykonalne w 72 h |
| Spóźnienie w trakcie wypadu | Po „Przelicz od teraz” plan liczy się z bieżącej pozycji i godziny; przystanki, które przestały się mieścić, idą na jutro |
| Rozkład ZTM wygasa w oknie 72 h | Ostrzeżenie; odcinki ZTM po dacie ważności liczone poziomem 1 i oznaczone jako szacunek |
| Brak sieci | Pełne planowanie offline na danych w pamięci; wyszukiwanie nowych miejsc spoza indeksu POI czeka w kolejce; godziny biorą się z OSM lub korekt użytkownika i są oznaczone jako mniej pewne |
| Limit API (80% progu) | Poziom 3 i fallback Google wyłączone do końca miesiąca; plan liczony lokalnie z informacją w ustawieniach |
| Wydarzenie z kalendarza nakłada się na zaakceptowany wypad | Konflikt oznaczony na czerwono, propozycja przeliczenia |
| Zmiana czasu (ostatnia niedziela marca i października) | Wszystkie czasy przechowywane z przesunięciem UTC; doba ma 23 lub 25 h w obliczeniach okien |
| Wizyta tylko po umówieniu | Przystanek planowany wyłącznie jako fixedStart; bez ustalonej godziny aplikacja prosi o jej wpisanie |
| Zadanie-kategoria bez kandydata w zasięgu maxDetour | Propozycja zwiększenia dopuszczalnego nadłożenia albo wskazania konkretnego miejsca |
| Dwa zadania w tym samym miejscu | Łączone w jeden przystanek z sumą czasów pobytu |
| Bardzo wczesny start (przed otwarciem pierwszego miejsca) | Wyjście z domu ustawione tak, by przyjazd wypadł nie wcześniej niż 5 min przed otwarciem |

## 9. Zakres: MVP / v1.1 / iOS / później

MVP sprawdza jedną hipotezę: czy plan liczony lokalnie z danych otwartych jest na tyle trafny, że użytkownik go akceptuje. Wszystko, co tej hipotezy nie testuje, jest odcięte.

| Funkcja | MVP (web) | v1.1 | iOS | Później | Uzasadnienie |
| --- | --- | --- | --- | --- | --- |
| Inbox z parserem języka naturalnego | Must |  |  |  | Rdzeń wartości |
| Tablica: przeciąganie spraw na dni, zaznaczanie wielu | Must |  |  |  | Główny sposób pracy z planem |
| Wklejanie listy, wiersz = zadanie | Must |  |  |  | Tani sposób na import z notatek; baza dla importu z Przypomnień |
| Typy dni, święta, niedziele handlowe | Must |  |  |  | Bez tego plany weekendowe są błędne |
| Szablony dostępności z przerwą | Must |  |  |  | Kluczowe dla osoby pracującej zdalnie |
| Planer: wstawianie, przegląd, przeszukiwanie lokalne | Must |  |  |  | Rdzeń wartości |
| Poziom 1 i 2 czasów przejazdu (szacunek, RAPTOR) | Must |  |  |  | Działa za 0 zł i offline |
| Potok danych (GTFS, POI, reguły) | Must |  |  |  | Warunek „zero ręcznej obsługi” |
| Wyjaśnienia „dlaczego” | Must |  |  |  | Bez nich nikt nie zaufa planowi |
| Zadania-kategorie z indeksu POI | Must |  |  |  | Nowe miejsca to częsty przypadek |
| Stan pojazdu, tryb trasy | Must |  |  |  | Inaczej plany z autem są błędne |
| Korekta godzin otwarcia przez użytkownika | Must |  |  |  | Najtańsza poprawa jakości danych |
| Korekta czasu dojazdu i osobiste tempo | Must |  |  |  | Naprawia błędy szacunku bez płatnych API |
| Godziny z Google Places (currentOpeningHours) | Must |  |  |  | Godziny na 7 dni z wyjątkami; główne źródło |
| Import z Apple Reminders przez Skróty i schowek | Should |  |  |  | Działa bez API; opiera się na wklejaniu listy |
| Udostępnianie planu jako obrazek z podsumowaniem | Should |  |  |  | Proste, bez kont i synchronizacji; odbiorca nie potrzebuje aplikacji |
| Google Calendar API + import .ics | Should |  |  |  | Ważne, ale plan działa bez tego |
| Poziom 3 (openrouteservice, Google Routes) | Should |  |  |  | Poprawia auto; nie blokuje testu |
| Warianty alternatywne | Should |  |  |  | Pierwszy plan bywa wystarczający |
| Upuszczenie karty na konkretną godzinę |  | Could |  |  | Wymaga dopracowanej osi czasu |
| Uczenie typowego czasu wizyty i kalibracja |  | Could |  |  | Wymaga historii |
| Lokalny graf pieszy i rowerowy z OSM |  | Could |  |  | Poprawa dokładności kosztem rozmiaru danych |
| GTFS-Realtime (opóźnienia ZTM) |  | Could |  |  | Ważne w dniu wyjścia, nie przy planowaniu |
| Powiadomienia „czas wychodzić” |  |  | Must |  | Na iOS niezawodne dopiero natywnie |
| EventKit: kalendarze i Przypomnienia, w obie strony |  |  | Must |  | Główny powód przejścia na natywną aplikację; zastępuje skróty |
| Lokalizacja w tle i automatyczne re-planowanie |  |  | Should |  | Wymaga natywnych uprawnień |
| Synchronizacja między urządzeniami |  |  | Could |  | Pierwszy element wymagający backendu |
| Współdzielenie planu na żywo z inną osobą |  |  |  | Won't (na razie) | Wymaga kont i serwera; obrazek pokrywa typową potrzebę |
| Rower miejski, hulajnogi |  |  |  | Won't (na razie) | Dodatkowe dane i stany pojazdu |
| Inne miasta |  |  |  | Won't (na razie) | Architektura gotowa, dane nie |

## 10. Metryki sukcesu

MVP uznajemy za udane, gdy po 4 tygodniach codziennego użycia spełnione są progi z tabeli. Wszystkie metryki liczone lokalnie, bez telemetrii wysyłanej z urządzenia.

| Metryka | Definicja | Próg MVP |
| --- | --- | --- |
| Akceptacja planu | % wypadów zaakceptowanych bez zmian kolejności i dnia | ≥ 70% |
| Błąd czasu przyjazdu | Mediana | planowany − faktyczny przyjazd |
| „Zamknięte drzwi” | Przystanki oznaczone przez użytkownika jako zamknięte po przyjeździe | ≤ 1 na 30 przystanków |
| Czas dodania sprawy | Od otwarcia aplikacji do zapisania zadania | Mediana ≤ 5 s |
| Czas planowania | Od „Zaplanuj” do wyświetlenia planu, 10 zadań | ≤ 2 s na iPhonie z ostatnich 4 lat |
| Zadania zrealizowane w 72 h | % zadań z inboxu zrobionych w oknie, w którym je zaplanowano | ≥ 60% |
| Koszt API | Suma miesięcznych opłat | 0 zł; nigdy powyżej 50 zł |
| Aktualność danych | Dni od ostatniej aktualizacji rozkładu w aplikacji | ≤ 2 dni przy codziennym użyciu |

## 11. Ryzyka i otwarte pytania

Największe ryzyko to trafność godzin otwarcia, nie algorytm. Dlatego pierwszy tydzień prac to pomiar, czy Google ma poprawne godziny dla miejsc, które faktycznie odwiedzasz, zanim powstanie UI.

| Ryzyko | Skutek | Mitygacja |
| --- | --- | --- |
| Błędne godziny w Google albo brak miejsca w Google | „Zamknięte drzwi”, utrata zaufania | Pomiar w tygodniu 1; OSM jako zapas; plakietki pewności; korekty użytkownika |
| Szacunek auta bez danych o ruchu myli się w szczycie | Spóźnienia na stałe punkty | Profile godzinowe, bufory 20%, weryfikacja Google dla odcinków w 24 h |
| Feed GTFS utrzymywany przez jedną osobę przestanie się aktualizować | Przestarzały rozkład | Monitoring feed\_end\_date w potoku; plan awaryjny z własnym uruchomieniem WarsawGTFS |
| Usunięcie danych PWA przez iOS | Utrata szablonów i bazy osobistej | Instalacja na ekranie początkowym w onboardingu; automatyczna kopia JSON |
| Wyciek klucza Google API | Nadużycie klucza i koszty | Klucz poza kodem i repozytorium (Pęk kluczy na Macu, ustawienia aplikacji na telefonie); ograniczenie do Places API i domeny aplikacji; dzienne limity w Cloud Console |
| Zmiana przepisów o handlu w niedziele | Błędne typy dni | Wersjonowany rules.json, test w potoku na liście dat |
| Zmiana zasad lub wyłączenie darmowych API (openrouteservice, Photon, Transitous) | Brak poziomu 3 lub wyszukiwania | Każde API za interfejsem z zamiennikiem; poziomy 1–2 działają bez sieci |
| Wydajność RAPTOR w Safari na starszym iPhonie | Planowanie dłuższe niż 2 s | Przycięcie GTFS do 14 dni, Web Worker, pomiar na iPhonie z 2022 r. w tygodniu 2 |

### Otwarte pytania

- [ ] Czy kod aplikacji będzie open source? Od tego zależy, czy można użyć Transitous.
- [ ] Którego kalendarza używasz na co dzień (Google, iCloud, inny)? Decyduje o integracji w MVP. Odpowiedź: Google Calendar zsynchronizowany z Kalendarzem Apple na iPhonie; w MVP web Google Calendar API, w aplikacji iOS EventKit czyta go bez Google API.
- [ ] Czy auto jest zawsze dostępne, czy bywa w użyciu przez kogoś innego?
- [ ] Czy godziny z OSM wystarczą jako zapas offline, czy aplikacja ma wymagać sieci do planowania? Do oceny po tygodniu 1.
- [ ] Czy aplikacja ma kiedyś obsługiwać więcej osób (komercyjnie)? Zmienia to warunki Transitous, GitHub Pages i Google.

## 12. Scenariusze testowe

Oba scenariusze przechodzą przez algorytm z sekcji 5 na szacunkach poziomu 1. Odległości są założonymi wartościami testowymi w linii prostej; w testach automatycznych stają się stałymi wejściowymi.

Parametry poziomu 1 użyte w obliczeniach: pieszo 80 m/min po drodze (odległość × 1,3); auto po drodze (× 1,4) 24 km/h w szczycie dnia roboczego, 29 km/h w sobotę, 35 km/h poza szczytem; ZTM: 5 min dojścia do przystanku, 4 min oczekiwania, przejazd 20 km/h po drodze (× 1,3), 5 min dojścia od przystanku.

### Scenariusz A: wtorek, praca zdalna

**Wejście.** Dom na Mokotowie. Praca 9:00–17:00, spotkanie 11:00–12:00, przerwa maks. 45 min między 12:30 a 14:30. Auto dostępne. Okno 72 h: wtorek–czwartek, wszystkie dni robocze.

| Zadanie | Czas | Ograniczenia | Założona odległość od domu |
| --- | --- | --- | --- |
| Paczka, konkretna poczta | 10 min | czynne do 20:00 | 800 m |
| Dowolna apteka po drodze | 5 min | maxDetour 10 min | kandydaci: 350 m od domu; 50 m od poczty |
| Sklep meblowy, Targówek | 90 min | tylko autem, czynne do 21:00, parking easy | 12,7 km |
| Kawa, Powiśle | 60 min | stała 18:30, parking hard | 5,9 km |
| Powrót do domu |  | przed 21:30 |  |

**Krok 1: okna dnia (wtorek).** Wypad w przerwie: 12:30–14:30, maks. 45 min. Popołudnie: 17:00–21:30, ze stałym punktem 18:30–19:30.

**Krok 2: przegląd przerwy.** Dwa warianty kolejności z kandydatami apteki:

| Wariant | Odcinki i pobyty | Razem |
| --- | --- | --- |
| Apteka przy domu → poczta | 6 + 5 + 9 + 10 + 13 min | 43 min |
| Poczta → apteka obok poczty | 13 + 10 + 1 + 5 + 13 min | 42 min |

Algorytm wybiera drugi wariant: krótszy o minutę. Odcinki piesze nie mają bufora, a kolejka na poczcie (+10 min) obowiązuje tylko w godzinach 15–18.

**Krok 3: sklep meblowy.** Dojazd we wtorek po 17:00: 12,7 km × 1,4 = 17,8 km przy 24 km/h = 45 min, plus 3 min parkowania i 9 min bufora (20%). Przyjazd 17:57, wyjście 19:27 — koliduje z kawą o 18:30. Po kawie, nawet przy dojeździe na kawę autem: wyjście z Powiśla 19:30, 5 min do auta, 17 min jazdy, 3 min parkowania; przyjazd 19:55, a ostatni możliwy przyjazd przy 90 min pobytu to 19:30. Wtorek odpada w obu kolejnościach.

**Krok 4: kawa.** ZTM: 5 + 4 + 23 + 5 min = 37 min, plus bufor 5 min (3 min + 2 min za przesiadkę). Auto: 21 min jazdy + 4 min bufora + 10 min parkowania + 5 min dojścia = 40 min. Wygrywa ZTM: krócej i bez ryzyka parkowania.

**Krok 5: przeniesienie.** Sklep meblowy trafia na środę 17:00, pierwszy wykonalny slot w oknie 72 h.

**Wynik: plan na wtorek**

| Godzina | Przystanek | Środek | Zapas |
| --- | --- | --- | --- |
| 12:30 | Wyjście z domu | pieszo |  |
| 12:43–12:53 | Poczta, paczka | pieszo | 7 h do zamknięcia |
| 12:54–12:59 | Apteka obok poczty | pieszo |  |
| 13:12 | Powrót do domu |  | 3 min do limitu 45 min |
| 17:48 | Wyjście na kawę | ZTM |  |
| 18:25 | Przyjazd na Powiśle |  | 5 min |
| 18:30–19:30 | Kawa |  |  |
| ok. 20:07 | Powrót do domu | ZTM | 83 min do 21:30 |

**Przeniesione na środę:** sklep meblowy. Wyjaśnienie w aplikacji: „Przed kawą: wyjście ze sklepu dopiero o 19:27, a kawa jest o 18:30. Po kawie: przyjazd 25 min po ostatniej sensownej godzinie wejścia (19:30). W środę 17:00: wyjazd autem, przyjazd 17:57, wyjście 19:27, w domu ok. 20:01.”

**Alternatywa:** sklep meblowy w czwartek 17:00, ten sam przebieg. Wynik niższy o 2,4 pkt (kara za późniejszy termin).

**Zmiana: spotkanie przedłuża się do 13:00.** Wypad w przerwie startuje o 13:00 i kończy się o 13:42, nadal w oknie do 14:30. Reszta planu bez zmian. Gdyby spotkanie trwało do 14:00, w oknie zostałoby 30 min przy potrzebnych 42 min; poczta i apteka przeszłyby na 17:00, z wyjściem na kawę prosto spod poczty.

### Scenariusz B: weekend z niedzielą niehandlową

**Wejście.** Planowanie w sobotę 9 stycznia 2027 o 10:00, okno: sobota–poniedziałek. Szablon weekendowy: wolne 9:00–22:00. Auto dostępne.

| Zadanie | Czas | Uwagi |
| --- | --- | --- |
| Sklep meblowy, Targówek | 90 min | tylko autem, sob. 10:00–21:00 |
| Kawiarnia z polecenia, Saska Kępa | 60 min | brak w lokalnym indeksie, godziny nieznane |
| Spacer w parku | 120 min | użytkownik wskazał niedzielę |

**Krok 1: typy dni.** Sobota 9.01 = saturday. Niedziela 10.01 = sunday-closed: w styczniu 2027 niedzielą handlową jest ostatnia niedziela, 31.01. Poniedziałek 11.01 = workday (Święto Trzech Króli wypadło w środę 6.01, poza oknem).

**Krok 2: nowe miejsce.** Brak w indeksie POI → Photon znajduje kawiarnię po nazwie i zwraca współrzędne (4,5 km od domu, 6 km od sklepu). Godziny pochodzą z Google: wyszukanie place\_id, potem Place Details z currentOpeningHours (1 zdarzenie Enterprise z 1000 darmowych). Zapisany zostaje place\_id; godziny trafiają tylko do planu na ten dzień, hoursConfidence = source. Gastronomia nie podlega zakazowi handlu, więc niedziela niehandlowa jej nie zamyka.

**Krok 3: sklep meblowy.** Niedziela wykluczona (zakaz handlu), poniedziałek możliwy dopiero po pracy. Najwyższy wynik daje sobota. Dojazd: 17,8 km przy 29 km/h = 37 min + 3 min parkowania + 4 min bufora.

**Krok 4: spacer.** Park nie ma godzin w OSM, więc kategoria używa domyślnego okna „za dnia”, liczonego lokalnie ze wschodu i zachodu słońca. W połowie stycznia w Warszawie to około 7:40–15:50 (do potwierdzenia w implementacji).

**Wynik: plan na sobotę i niedzielę**

| Dzień | Godzina | Przystanek | Środek |
| --- | --- | --- | --- |
| Sobota | 10:15 | Wyjście z domu | auto |
| Sobota | 10:59–12:29 | Sklep meblowy |  |
| Sobota | 12:55–13:55 | Kawiarnia (17 min jazdy + 5 min parkowania + 2 min bufora + 2 min dojścia) | auto |
| Sobota | ok. 14:10 | Powrót do domu, auto w domu | auto |
| Niedziela | 11:00–13:00 | Spacer w parku | pieszo |

Start o 10:15 to planowanie o 10:00 plus domyślne 15 min na przygotowanie.

**Alternatywa:** kawiarnia w niedzielę po spacerze (13:15–14:15), sobota tylko ze sklepem. Wynik niższy przez późniejszy termin, ale bez auta w niedzielę.

**Kontrola negatywna:** gdy użytkownik ręcznie przesunie sklep meblowy na niedzielę, aplikacja odrzuci slot z komunikatem „Niedziela niehandlowa: sklep prawdopodobnie zamknięty. Najbliższe terminy: dziś do 19:30 lub poniedziałek po 17:00.”

## 13. Plan realizacji

Najpierw web MVP do sprawdzenia logiki w codziennym użyciu, potem od razu natywna aplikacja w SwiftUI, bez etapu pośredniego z Capacitorem. Każdy etap kończy się bramką z mierzalnym kryterium; bez jej spełnienia nie zaczyna się kolejnego.

```text
Diagram: plan realizacji
[Ryzyko danych, tydzień 1] --Bramka 1: godziny w Google ≥ 90%--> [Web MVP, tygodnie 2–5]
--Bramka 2 (decyzja): progi z sekcji 10--> [Natywna: UI, SwiftUI + EventKit, rdzeń JS]
--Bramka 3: testy zgodne 1:1--> [Natywna: rdzeń w Swift, bez JavaScriptCore]
```

Bramka 2 to główna decyzja: po niej zaczyna się praca nad aplikacją natywną, a wersja webowa staje się wzorcem zachowania.

### Etapy i kryteria przejścia

1. **Ryzyko danych (tydzień 1).** Pomiar jakości godzin otwarcia w Google i w OSM na próbce 30 miejsc, które faktycznie odwiedzasz; uruchomienie potoku danych (sekcja 6.4).
   - Bramka 1: co najmniej 90% miejsc z próbki ma w Google godziny zgodne z rzeczywistością; potok publikuje manifest codziennie bez błędów przez 5 dni; paczka GTFS po kompresji poniżej 10 MB.
   - Gdy Google wyjdzie poniżej 90%: przy dodawaniu nowego miejsca aplikacja domyślnie prosi o potwierdzenie godzin (korekta użytkownika). Wynik OSM na tej samej próbce rozstrzyga, czy planowanie offline ma sens.
2. **Web MVP (tygodnie 2–5).** Rdzeń w TypeScript i UI w przeglądarce, zakres „Must” z sekcji 9. Kalendarz przez Google Calendar API, Przypomnienia przez schowek. Codzienne użycie w Safari na iPhonie.
   - Bramka 2: progi z sekcji 10 spełnione przez ostatnie 2 tygodnie (zwłaszcza akceptacja planu ≥ 70% i błąd czasu przyjazdu ≤ 7 min); model danych bez zmian od 2 tygodni; co najmniej 20 testów porównawczych (scenariusze A i B oraz przypadki z realnego użycia).
3. **Natywna aplikacja: UI.** SwiftUI, EventKit (kalendarz i Przypomnienia), powiadomienia lokalne, lokalizacja. Rdzeń TypeScript bez zmian, uruchamiany w JavaScriptCore. Import danych z wersji webowej przez plik JSON.
   - Bramka 3: wszystkie testy porównawcze przechodzą przez rdzeń w JavaScriptCore z wynikiem identycznym jak w wersji webowej; import danych działa; tydzień codziennego użycia bez regresji.
4. **Natywna aplikacja: rdzeń.** Przepisanie rdzenia na Swift moduł po module: model danych i reguły dni, planer, RAPTOR. Parser godzin otwarcia z OSM: biblioteka w Ruście podłączona do Swifta albo pozostawiony w JavaScriptCore jako jedyny moduł JS.
   - Koniec: każdy moduł w Swift przechodzi te same testy porównawcze; planowanie 10 zadań poniżej 2 s; JavaScriptCore usunięty lub ograniczony do parsera godzin.

### Jak zlecać pracę Claude'owi

- **Etapy 1–2:** Claude Code z tym PRD jako specyfikacją, praca według user stories; testy porównawcze powstają razem z kodem.
- **Etapy 3–4:** Claude Code albo agent Claude w Xcode z trzema wejściami: PRD, działająca wersja webowa jako wzorzec zachowania i testy porównawcze jako definicja „gotowe”.
- **Podpisywanie:** własny certyfikat i profil; buildy deweloperski i codzienny z różnym bundle ID, jeśli profil ma wildcard.

## Źródła

Stan na 12 grudnia 2026. Ceny, progi i zasady API trzeba potwierdzić przed startem.

- Google Maps Platform: [kategorie cenowe i darmowe progi](https://developers.google.com/maps/billing-and-pricing/pricing-categories), [FAQ progów Essentials / Pro / Enterprise](https://developers.google.com/maps/billing-and-pricing/faq), [cennik](https://developers.google.com/maps/billing-and-pricing/pricing), [Place Details (New) i SKU pól](https://developers.google.com/maps/documentation/places/web-service/place-details), [poziomy ruchu w Routes API](https://developers.google.com/maps/documentation/routes/config_trade_offs), [RoutingPreference](https://developers.google.com/maps/ai/maps-experience-agent-tools/reference/rest/Shared.Types/RoutingPreference), [warunki usług (cache place\_id)](https://cloud.google.com/archive/maps-platform/terms/maps-service-terms-20250604?hl=de)
- [Zasady Nominatim (OSMF)](https://operations.osmfoundation.org/policies/nominatim/) i [podsumowanie na wiki OSM](https://wiki.openstreetmap.org/wiki/Nominatim)
- [Zasady API Transitous](https://transitous.org/api/)
- [Plany openrouteservice](https://openrouteservice.org/plans/)
- [GTFS dla Warszawy, mkuran.pl](https://mkuran.pl/gtfs) i [skrypt WarsawGTFS](https://github.com/MKuranowski/WarsawGTFS)
- [opening\_hours.js](https://www.npmjs.com/package/opening_hours), [poland-public-holidays](https://www.npmjs.com/package/poland-public-holidays)
- Niedziele handlowe: [lista 2026 (TVP Info)](https://www.tvp.info/90851800/niedziele-handlowe-w-2026-roku-kiedy-najblizsza-w-styczniu), [lista 2026 (wroclaw.pl)](https://www.wroclaw.pl/przedsiebiorczy-wroclaw/niedziele-handlowe-2026-czy-13-wrzesnia-to-niedziela-hanlowa), [lista 2027 (Eska)](https://www.eska.pl/news/niedziele-handlowe-2027-kalendarz-i-daty-wszystkich-niedziel-handlowych-sprawdz-kiedy-zrobisz-zakupy-aa-F1Bf-jbkw-eBsq.html)
- [Limity GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
- PWA na iOS: [zestawienie możliwości (firt.dev)](https://firt.dev/notes/pwa-ios/), [oś czasu wersji iOS (MobiLoud)](https://www.mobiloud.com/blog/progressive-web-apps-ios), [pamięć Safari vs PWA (Tigren)](https://www.tigren.com/?p=80784)
