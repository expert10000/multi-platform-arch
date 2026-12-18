# Paper 5 — macierz interoperacyjności Docker

Macierz dotyczy czterech hostów z CA-19 i backendów Docker współdzielących metadane SQLite. Status **CA-19** oznacza obserwację z 15 grudnia 2026 r. na `0ef55f2`. Status **DO TESTU** oznacza, że kod udostępnia trasę, a w tym rozszerzeniu brakuje wykonanej próby GUI. Dotychczasowe dowody CA-18, CA-19 i CA-20 są opisane w [manuskrypcie](paper5-paper.md#four-runtime-docker-and-portable-host-verification).

| Host | Node.js · 13400 | Spring Boot · 13200 | ASP.NET Core · 13300 | Python · 13100 | Edycja metadanych w GUI |
| --- | --- | --- | --- | --- | --- |
| Web | **CA-19** | DO TESTU przez Web z Node | DO TESTU | DO TESTU | Nieobsługiwana |
| Electron dla Windows | DO TESTU | DO TESTU | DO TESTU | **CA-19** | Tytuł, status, tagi |
| Uno Desktop (portable Windows) | DO TESTU | DO TESTU | **CA-19** | DO TESTU | Tytuł, status, tagi |
| MAUI Windows (portable) | DO TESTU | **CA-19** | DO TESTU | DO TESTU | Nieobsługiwana, odczyt i odświeżanie |

**Uno WASM** jest dodatkowym hostem poza mianownikiem 16. Cztery trasy **DO TESTU** używają `http://127.0.0.1:16083/` oraz odpowiednio `/api/node`, `/api/spring`, `/api/aspnet` i `/api/python`. Sprawdzenie obejmuje również `/api/selected` ustawione przez Central Admin przy uruchomieniu, odczyt w przeglądarce oraz edycję i weryfikację tego samego ID. Gateway udostępnia odczyt listy dokumentów i `PUT /documents/{id}`. Odczyt pojedynczego dokumentu przez gateway jest nieobsługiwany. Tester sprawdza jego ID na liście gateway oraz przez opublikowane API backendu.

## Wejścia i granice konfiguracji

| Host | Uruchomienie dla backendów Docker |
| --- | --- |
| Web | Node.js `http://127.0.0.1:13400/web/`, ASP.NET Core `http://127.0.0.1:13300/web/`, Python `http://127.0.0.1:13100/web/`. Dla Spring Boot użyj `http://127.0.0.1:13400/web/?backend=spring`. Portal ładuje zasoby z 13400 i kieruje API na 13200. |
| Electron dla Windows | Uruchom lokalną aplikację Electron, wpisz opublikowany URL backendu w **Backend URL** i użyj **Connect**. Natywny launcher/lokalna telemetria Electron w Central Admin przyjmują porty natywne. |
| Uno Desktop i MAUI Windows | W Central Admin wybierz **Portable Windows**, host, lokalizację **Docker Desktop**, backend i **Launch**. Zamknij poprzednie okno przed kolejnym uruchomieniem przez Central Admin. |
| Uno WASM | W Central Admin wybierz **Docker Desktop → Uno WASM**, backend i **Launch**. Po przełączeniu odśwież kartę na porcie 16083 i w aplikacji potwierdź wybrany backend. |

Bezpośrednie `http://127.0.0.1:13200/web/` jest nieobsługiwane przez obecny obraz Spring Boot, który zawiera JAR bez zasobów Web. Dla Python i ASP.NET Core użyj ich własnych adresów Web. Parametry `?backend=python` i `?backend=aspnet` na stronie Node wskazują porty natywne 3100 i 3300. Izolowana pamięć SQLite w bieżącym projekcie Compose i kontener MAUI **Windows** są nieobsługiwane. Profile noVNC Electron, Uno Skia i MAUI GTK4 są odrębnymi aplikacjami od okien Windows objętych tą macierzą.

Źródła konfiguracji obejmują [kod Web](../apps/hosts/web/public/app.js), [obraz Spring](../deploy/docker/spring.Dockerfile), [Central Admin](../apps/hosts/admin/public/deploymentSelector.js), [wybór backendu Compose](../apps/backends/node/src/dockerController.js), [kod MAUI Windows](../apps/hosts/maui/DzoneMauiHost/MainPage.xaml.cs) oraz [proxy WASM](../deploy/docker/desktop-probes/serve.py).

## Powtórzenie na Windows x64 z Docker Desktop

W katalogu repozytorium i przy włączonym silniku Linux w Docker Desktop wykonaj w pierwszej sesji PowerShell poniższe polecenia. Korzystają z checkoutowego projektu Compose. Jeśli działa osobny projekt zajmujący te same porty, zatrzymaj go przed uruchomieniem bez usuwania jego woluminów. Przebudowa portable dotyczy pakietów w checkoutowym katalogu `dist/portable/win-x64`.

```powershell
docker version
docker compose version
git rev-parse HEAD
.\scripts\setup-portable-windows.ps1 -Docker -DockerProfile python,aspnet,uno-wasm -Rebuild
```

W drugiej sesji uruchom najpierw próbę **HTTP**. Tworzy syntetyczny dokument przez Node. Każdy z czterech backendów kolejno odczytuje poprzednią wersję, zapisuje nowy tytuł, status i tag pod tym samym ID, a następnie wszystkie cztery potwierdzają metadane. Sprawdzane są też tożsamość runtime oraz brak duplikatu w testowym workspace.

```powershell
$node = '.\bin\portable-node\node.exe'
& $node .\scripts\test-paper5-docker-matrix.js --execute
```

**Próby GUI** uruchamiaj po jednej, w interaktywnej sesji. Polecenia zatrzymują się na instrukcjach dla operatora. Dla Electron zainstaluj zależności zgodnie z istniejącą instrukcją, a okno otwórz w trzeciej sesji.

```powershell
$env:PATH = (Resolve-Path .\bin\portable-node).Path + ';' + $env:PATH
npm --prefix apps/hosts/electron install
$env:DZONE_BACKEND_URL = 'http://127.0.0.1:13400'
npm run start:host:electron
```

```powershell
& $node .\scripts\test-paper5-docker-matrix.js --execute --host web
& $node .\scripts\test-paper5-docker-matrix.js --execute --host electron
& $node .\scripts\test-paper5-docker-matrix.js --execute --host uno
& $node .\scripts\test-paper5-docker-matrix.js --execute --host maui
& $node .\scripts\test-paper5-docker-matrix.js --execute --host uno-wasm
```

1. W każdej próbie wybierz testowy workspace podany w terminalu. Zachowaj zrzut odczytu przed zmianą z widoczną tożsamością backendu. W Web, Electron i WASM zapisz też widoczny URL udanego żądania listy dokumentów w Network. Na Windows portable runner zapisuje świeże zgłoszenie połączenia hosta z Central Admin.
2. W Electron, Uno Desktop i Uno WASM wykonaj edycję w uruchomionym hoście. W Web i MAUI wykonaj odświeżenie po zmianie wykonanej przez runner przez HTTP. Zapisz drugi zrzut po wyświetleniu zmienionego dokumentu. W Electron i WASM dołącz na nim widoczne udane żądanie PUT skierowane do wybranego backendu. Jeśli pełne ID jest widoczne w oknie, uwzględnij je na zrzucie. W pozostałych oknach zachowaj unikatowy tytuł i workspace, a tożsamość ID potwierdzą zapisane odpowiedzi HTTP.
3. Po zakończeniu biegu otwórz **Central Admin → Experiment Lab → Cross-runtime readback**, wybierz **Docker Desktop**, ten sam workspace i dokument, wykonaj weryfikację i zapisz **Export JSON** w katalogu biegu. Zachowaj również wersje Docker/Compose z terminala oraz zrzuty bez danych osobowych.

Każdy bieg zapisuje `matrix.json` w nowym katalogu pod `.local/paper5-docker-matrix/`. Raport zawiera commit, stan checkoutu, snapshot Compose, ID syntetycznego dokumentu, obserwacje per backend i wyniki odczytu w tym samym formacie co eksport Central Admin. Syntetyczny dokument i workspace pozostają dostępne do eksportu. Powtórzenie tworzy nową parę; runner nie zmienia dokumentów z CA-18–CA-20.

`PASS_HTTP` dotyczy operacji API. `OBSERVED_REVIEW_REQUIRED` oznacza wykonaną próbę z deklaracją operatora, plikami PNG i niezależnym odczytem API. Przed zmianą komórki na PASS zweryfikuj treść zrzutów i eksport JSON. Dla edycji w Electron, Uno Desktop i WASM zrzut po edycji musi pokazywać efekt natywnej akcji zapisu, a dla Web i MAUI poprawny odczyt po zmianie HTTP. Brak lub błąd kroku zatrzymuje bieg, a kolejne trasy pozostają `NOT_RUN`. Procedura nie obejmuje restartu kontenerów ani plików z wcześniejszego CA-20.
