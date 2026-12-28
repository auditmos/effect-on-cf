---
name: effect-on-cf
description: Zasady budowania projektów z template'u effect-on-cf. Użyj przed każdą nową funkcją, aplikacją, procedurą RPC, endpointem, ekranem, logowaniem, migracją lub testem w tym repo oraz zanim zadasz człowiekowi pytanie o architekturę.
---

# Zasady pracy agentów z template'em effect-on-cf

Agent, który buduje projekt z template'u `effect-on-cf`, stosuje te zasady bez pytania. Pytanie do człowieka jest uzasadnione tylko w przypadkach z sekcji 1.

Przykład `users` jest wzorem dla każdej kolejnej funkcji. Template nie zawiera logowania, ról, układu panelu ani seeda. Buduj je według sekcji 7 i gotowego kodu w [references/szkielet-panelu.md](references/szkielet-panelu.md).

## 1. Zanim zapytasz

1. **Z1. Szukaj odpowiedzi w tej kolejności:** ten plik, istniejący przykład `users` w repo, źródła i przykłady w `node_modules/effect` (`src`, `ai-docs`), dokumentacja Cloudflare. Pierwsza odpowiedź wygrywa.
2. **Z2. Pytaj człowieka tylko o:** znaczenie biznesowe, listę ról i ich uprawnień, dane osobowe, koszty, usunięcie danych, publiczny kontrakt API i nazwę domeny.
3. **Z3. Brak domeny, projektu graficznego ani dostawcy poczty nie blokuje pracy.** Przyjmij wartość z konfiguracji, zapisz założenie i idź dalej.
4. **Z4. Wybór między RPC a API jest odwracalny.** Logika leży w pakietach, więc przeniesienie to nowy handler. Wybierz według sekcji 4 i nie eskaluj.

## 2. Gdzie co leży

| Co powstaje | Miejsce | Zasada |
| --- | --- | --- |
| Typy, walidacja, błędy domenowe | `packages/domain` | Jedna definicja dla wszystkich aplikacji |
| Tabele, migracje, zapytania | `packages/db` | SQL tylko tutaj, nigdy w handlerze |
| Kształt wejścia, wyjścia i błędów | `packages/contracts/src/{api,rpc}` | Bez implementacji |
| Operacje AI | `packages/ai/src/operations` | Model podaje punkt wejścia |
| Kontrolki i tokeny | `packages/ui` | Układ stron należy do aplikacji |
| Ekrany i atomy | `apps/react-app/src` | Tylko klient RPC, bez bazy |
| Procedury panelu | `apps/react-app/worker` | Cienkie handlery |
| API publiczne, MCP, CLI | `apps/{api,mcp,cli}` | MCP i CLI wołają API, nie bazę |

1. **M1. Zależności idą w jedną stronę:** `domain`, potem `db` i `contracts`, potem `apps`. Kontrakt nigdy nie importuje `db`.
2. **M2. Handler nie zawiera SQL ani reguł biznesowych.** Woła zapytanie lub usługę z pakietu i zwraca kształt z kontraktu.
3. **M3. O tym, skąd bierze się baza, model i sesja, decyduje wyłącznie punkt wejścia** (`index.ts`). Reszta prosi o usługę.

## 3. Kolejność pracy nad funkcją

Kolejność jest stała. Nie zaczynaj od ekranu.

1. Schemat i błędy w `domain`, tabela i migracja w `db`.
2. Zapytanie w `db/src/queries` i test na prawdziwym Postgresie.
3. Kontrakt: wejście, wynik, błędy, dozwolone role.
4. Handler i podpięcie grupy w `runtime.ts`.
5. Atom i ekran albo komenda, albo narzędzie MCP.
6. Test na granicy Workera, potem `build`, `check`, `test`.

## 4. Który interfejs wybrać

| Kto woła | Użyj | Dlaczego |
| --- | --- | --- |
| Nasz ekran | RPC w Workerze panelu | Obie strony są nasze, kształt można zmieniać |
| Ktoś spoza repo, CLI, aplikacja mobilna | HttpApi | To umowa, której nie wolno łamać |
| Asystent AI użytkownika | MCP | Standard dla zdalnych agentów |
| Agent w terminalu | CLI z `--json` | Agent i tak pracuje w terminalu |
| Praca dłuższa niż żądanie lub według harmonogramu | Osobny Worker z Durable Objects | RPC zleca, ekran odpytuje o postęp |
| Wideo, obrazy, ciężkie obliczenia | Kontener wywołany z tego Workera | Worker tylko nadzoruje |

1. **I1. Panel nie woła publicznego API po dane.** Ma własne RPC pod `/rpc` na tym samym hoście, bez CORS.
2. **I2. Nie dodawaj aplikacji na zapas.** Pełna architektura bywa przesadą. Zacznij od panelu i bazy, a kolejny Worker dodaj, gdy wymusza go tabela powyżej.
3. **I3. Publiczne API wersjonuj od pierwszego klienta zewnętrznego.** Template ma samo `/api`; docelowo `/api/v1`.

## 5. Kontrakty i błędy

1. **K1. Wejście, wynik i każdy oczekiwany błąd mają schemat.** Handler nie waliduje ponownie.
2. **K2. Błąd oczekiwany jest typem w kontrakcie, nieoczekiwany kończy się `Effect.orDie`.**
3. **K3. Każdy punkt API ma adnotację `OpenApi.Summary`.** Z niej powstaje dokumentacja pod `/api/docs`. Przykład `users` jeszcze jej nie ma, dodawaj ją w nowych punktach.
4. **K4. Kontrakt RPC dekoduje dane przed sprawdzeniem sesji.** Niezalogowany dostanie więc komunikat walidacji. Nie wpisuj do nich niczego poufnego.

## 6. Baza i połączenia

1. **B1. Router i handlery powstają raz na izolat, połączenie z bazą w każdym żądaniu.** Połączenia z jednego żądania nie wolno użyć w innym.
2. **B2. W template każde wywołanie w paczce RPC otwiera własne połączenie.** Nie wynoś go do zmiennej modułu.
3. **B3. Panel używa konfiguracji Hyperdrive z wyłączonym cache.** Domyślnie wyniki `SELECT` są cache'owane do 60 s i zapis ich nie unieważnia, więc lista po dodaniu rekordu może wrócić stara, a cofnięta sesja dalej działać. Lokalnie tego nie widać. Cloudflare zaleca połączenie bez cache dla logowania, uprawnień i odczytu zaraz po zapisie. ([dokumentacja](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/))
4. **B4. Kolumny czasu to `timestamp with time zone`.** Nie kopiuj `timestamp` bez strefy z tabeli `users`: na bazie z inną strefą niż UTC wartość wraca przesunięta.
5. **B5. Zmiana schematu to zawsze wygenerowana migracja:** `db:generate`, przegląd SQL, `db:check`, commit. `db:push` nie służy do wspólnych baz.

## 7. Szkielet panelu

Powstaje przed pierwszą funkcją z ekranem, jako osobna praca infrastrukturalna, w tej kolejności: brama i sesja, middleware z rolami, `/login`, układ z nawigacją, seed, test w przeglądarce. Logowanie należy do aplikacji webowej, także dla MCP i CLI.

### Sesja

1. **P1. Przeglądarka zna jeden adres: panel.** SPA, `/rpc` i `/api/auth/*` są pod tym samym hostem.
2. **P2. Nowy projekt: `/api/auth/*` obsługuje Worker panelu.** Jeśli logowanie stoi już w `apps/api`, panel przekazuje `/api/*` przez service binding `bindings.worker({ worker: "api" })`. Dla przeglądarki wynik jest ten sam.
3. **P3. Ciasteczko sesji jest tylko dla hosta panelu:** `__Host-`, `Secure`, `HttpOnly`, `SameSite=Lax`, bez `Domain`. Ciasteczko dla domeny nadrzędnej trafia do każdej subdomeny i wymaga wcześniejszej decyzji o domenie. Nie stosuj go.
4. **P4. Domena nie blokuje szkieletu.** Kod używa ścieżek względnych, a adres jest tylko wartością konfiguracji.
5. **P5. Każda nowa ścieżka Workera trafia do `runWorkerFirst`.** Bez wpisu `/api/*` zapytanie GET zwraca stronę SPA ze statusem 200, a POST 405.
6. **P6. Worker odrzuca `/rpc` z obcym lub pustym nagłówkiem `Origin`.** Serwer RPC nie sprawdza typu treści. Bez tej kontroli żądanie `text/plain` z obcej strony dociera do bazy.

### Rola w każdej procedurze

7. **P7. Sesję i rolę sprawdza jedno middleware RPC, nie handler.** Dostarcza `CurrentUser` albo zwraca `Unauthorized` lub `Forbidden`, zanim otworzy się połączenie handlera z bazą.
8. **P8. Dozwolone role są adnotacją przy procedurze w kontrakcie.** Brak adnotacji oznacza brak dostępu dla wszystkich.

```ts
export const createUser = Rpc.make("createUser", { payload, success, error })
  .annotate(AllowedRoles, ["admin"])

export const UsersRpc = RpcGroup.make(getUser, listUsers, createUser)
  .middleware(SessionMiddleware) // zawsze ostatnie
```

9. **P9. `.middleware(...)` stoi na końcu grupy.** Procedura dodana po nim jest niechroniona, a kompilator milczy. Dlatego test przechodzi po `UsersRpc.requests` i wymaga middleware oraz co najmniej jednej roli.
10. **P10. Tożsamość czytaj wyłącznie z ciasteczka sesji.** Klient może dopisać dowolny nagłówek w treści wywołania RPC, więc `x-user-id` nie jest dowodem.
11. **P11. Rola odpowiada na pytanie „czy wolno", a zapytanie na „czyje dane".** Filtr po właścicielu lub organizacji jest warunkiem w SQL i pochodzi z `CurrentUser`, nigdy z danych wejściowych.

### Ekran logowania i układ

12. **P12. Szkielet zawiera to, bez czego żadna funkcja nie dojdzie do swojego ekranu:** `/login`, wylogowanie, trasę nadrzędną z nawigacją, stany ładowania, błędu i braku uprawnień.
13. **P13. Kryterium akceptacji należy do funkcji, kod może powstać wcześniej.** Szkielet robi działającą ścieżkę podstawową logowania. Funkcja „logowanie" odbiera kryteria i dokłada resztę, na przykład wygasły kod czy limit prób.
14. **P14. Ukrycie przycisku lub trasy to wygoda, nie ochrona.** Decyduje zawsze serwer.

### Dane do testów w przeglądarce

15. **P15. Skrypt `db:seed` czyści i zasila bazę zawsze tak samo:** stałe identyfikatory, daty i po jednym użytkowniku na rolę. Działa tylko na `localhost`.
16. **P16. Dane są wymyślone, w domenie `example.com`.** Seed używa tych samych funkcji co testy zapytań.
17. **P17. Test w przeglądarce loguje się prawdziwą ścieżką.** Kod jednorazowy przechwytuje testowa warstwa wysyłki poczty. Żadnego tylnego wejścia w kodzie produkcyjnym.

## 8. React i atomy

1. **R1. Domyślnie Effect Atom, nie TanStack Query.** Obietnica gubi typ błędu, atom zachowuje go aż do ekranu.
2. **R2. Jeden klient RPC na grupę, na poziomie modułu.**
3. **R3. Zapis i odczyt tej samej listy mają wspólny `reactivityKeys`.** Wtedy lista odświeża się sama.
4. **R4. Ekran obsługuje trzy stany:** ładowanie, sukces, błąd rozpoznany po `_tag`. Przy odświeżaniu zostają poprzednie dane.
5. **R5. `Unauthorized` prowadzi do `/login` w jednym miejscu,** a nie w każdym komponencie.

## 9. API publiczne, CLI i MCP

1. **H1. Uwierzytelnianie API to middleware w kontrakcie,** z kluczem `x-api-key` i tokenem CLI, które dostarcza ten sam `CurrentUser`.
2. **H2. Klient HTTP powstaje z kontraktu** (`HttpApiClient.make(WorkerApi)`). Nie pisz `fetch` ręcznie.
3. **H3. CLI: schemat na każdej fladze, `--json`, stałe kody wyjścia, limit 10 s, ponawianie tylko odczytów.**
4. **H4. Narzędzie MCP ma opis, kiedy go użyć, oraz schemat wejścia, wyniku i błędu.**
5. **H5. Zdalny MCP bez logowania wystawia tylko `health`.** Dane użytkowników dopiero po OAuth.

## 10. Operacje AI

1. **O1. Wejście i wynik mają schemat, a operacja nie zna nazwy modelu.** Model jest warstwą w punkcie wejścia.
2. **O2. Każde wywołanie ma limit czasu i ponawianie tylko błędów przejściowych.**
3. **O3. Zmiana promptu lub modelu wymaga porównania na zestawie przypadków.**

## 11. Testy

| Warstwa | Co sprawdzić | Wzór w repo |
| --- | --- | --- |
| Zapytania | Wynik, brak rekordu, duplikat, zbyt długie pole | `packages/db/test/integration` |
| Worker | Zły kształt nie otwiera bazy, połączenie się zamyka | `apps/react-app/test/worker.test.ts` |
| Dostęp | Brak sesji, zła rola, dobra rola, cała paczka, każda procedura ma rolę | `references/szkielet-panelu.md` |
| Atomy | Udany zapis odświeża listę, nieudany zostawia dane | `users-atoms.test.ts` |
| Przeglądarka | Logowanie i jedna ścieżka na funkcję | Brak, dodaj ze szkieletem |

1. **T1. Testy zapytań idą na prawdziwym Postgresie, każdy na własnej bazie.** Nie zastępuj go atrapą.
2. **T2. Funkcja jest gotowa, gdy przechodzą kolejno:** `bun run build`, `bun run check`, `bun run --filter @repo/db db:check`, `bun test`. W świeżym klonie `check` przed `build` zgłasza błąd, bo nie ma jeszcze wygenerowanego drzewa tras.

## 12. Cloudflare i środowisko lokalne

1. **C1. Używaj `cf` i `cloudflare.config.ts`,** nie `wrangler.jsonc`. Po zmianie bindingów uruchom `cf-typegen`.
2. **C2. Panel z bindingiem do `api` wymaga dwóch serwerów i wspólnego rejestru.** W przypiętych wersjach `api` zapisuje się w innym katalogu niż ten, który czyta panel, i binding zwraca 503 „Worker not found". Ustaw obu tę samą zmienną `CLOUDFLARE_DEV_REGISTRY_PATH`.
3. **C3. Sekrety nie trafiają do `cloudflare.config.ts` ani do repo.**

## 13. Czemu ufać przy sprzeczności

1. **S1. Wygrywa kod w `apps` i `packages` oraz źródła zainstalowane w `node_modules/effect`.** `repos/effect` to stara migawka: nie wzoruj się na niej.
2. **S2. Zapytania to szablon SQL z Effect.** Drizzle służy tylko do tabel i migracji, więc nie pisz `db.select()`.
3. **S3. Wiedza z pamięci o Effect bywa nieaktualna.** Moduły to `effect/http`, `effect/http-api`, `effect/rpc`, `effect/sql`, `effect/reactivity`, `effect/ai` i `effect/cli`, bez członu `unstable`.

## 14. Najczęstsze pytania i gotowe odpowiedzi

| Pytanie | Odpowiedź | Reguły |
| --- | --- | --- |
| Jak panel sprawdza sesję założoną przez `apps/api`? | Jeden host, `/api/*` przez service binding, sesja sprawdzana w middleware RPC na tej samej bazie | P1, P2, P7 |
| Czy czekać na decyzję o domenie? | Nie, domena jest wartością konfiguracji | P3, P4 |
| Jak wymusić rolę w każdej procedurze? | Adnotacja w kontrakcie, domyślnie brak dostępu, test całej grupy | P7, P8, P9 |
| Ekran logowania w szkielecie czy w osobnej funkcji? | Kod w szkielecie, kryteria odbiera funkcja | P12, P13 |
| Skąd dane do testów w przeglądarce? | `db:seed` i logowanie prawdziwą ścieżką | P15, P16, P17 |
| RPC czy API? | Nasz ekran: RPC. Ktokolwiek spoza repo: API | sekcja 4 |
| Gdzie dać długie zadanie? | Osobny Worker z Durable Objects, ekran odpytuje o postęp | sekcja 4 |
| Czy dodać nową bibliotekę? | Najpierw sprawdź moduły Effect i `packages`. Nową dodaj, gdy żaden nie pokrywa potrzeby | Z1 |
