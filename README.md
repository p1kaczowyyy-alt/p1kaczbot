# P1kaczBot

Discord bot z panelem WWW do zarządzania serwerem.

## Funkcje

- **Tickety** — prywatne kanały, kategoria, rola supportu, zamykanie i log zamknięcia.
- **Konkursy** — przycisk dołączania, licznik uczestników, automatyczne losowanie po czasie i log zakończenia.
- **Embeds** — wysyłanie wiadomości embed z panelu WWW lub komendy `/embed`.
- **Autorola** — automatyczne nadawanie wskazanej roli nowym osobom.
- **Powitania** — konfigurowalna wiadomość z `{user}` i `{server}`.
- **Invite logger** — próba ustalenia, kto zaprosił nową osobę.
- **Panel WWW** — logowanie przez Discord OAuth2; serwery widoczne tylko dla osób z uprawnieniem Administrator lub Zarządzanie serwerem.

Dane ustawień, ticketów i konkursów są przechowywane lokalnie w SQLite w folderze `data/`.

## Wymagania

- Node.js 20.11 lub nowszy (zalecane Node.js 22 LTS)
- Aplikacja utworzona w [Discord Developer Portal](https://discord.com/developers/applications)
- Bot dodany na serwer z wymaganymi uprawnieniami

## 1. Konfiguracja aplikacji Discord

1. Otwórz Discord Developer Portal i utwórz aplikację.
2. W zakładce **Bot** utwórz bota i skopiuj jego token.
3. Włącz **Server Members Intent** oraz **Guild Invites Intent** w sekcji Privileged Gateway Intents, jeśli są dostępne.
4. W zakładce **OAuth2** skopiuj Client ID i Client Secret.
5. W OAuth2 dodaj Redirect URL dokładnie taki jak adres panelu z końcówką `/auth/discord/callback`, np. `http://localhost:3000/auth/discord/callback`.
6. Wygeneruj link zaproszenia OAuth2 z zakresami `bot` i `applications.commands`. Bot potrzebuje uprawnień:
   - View Channels, Send Messages, Embed Links, Read Message History
   - Manage Channels (tworzenie i zamykanie ticketów)
   - Manage Roles (autorola; najwyższa rola bota musi być nad rolą nadawaną)
   - Manage Server (odczyt zaproszeń do invite loggera)

Nie publikuj tokenu bota ani Client Secret. Nie wpisuj ich do kodu ani na GitHub.

## 2. Instalacja

Sklonuj repozytorium i przejdź do folderu:

```bash
git clone https://github.com/p1kaczowyyy-alt/p1kaczbot.git
cd p1kaczbot
npm install
```

Skopiuj `.env.example` do `.env` i uzupełnij:

```env
DISCORD_TOKEN=token_bota
CLIENT_ID=id_aplikacji
CLIENT_SECRET=sekret_oauth2
DASHBOARD_URL=http://localhost:3000
SESSION_SECRET=dlugi-losowy-sekret
PORT=3000
```

Na Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

## 3. Uruchomienie

Zarejestruj komendy slash (wystarczy po dodaniu lub zmianie komend):

```bash
npm run deploy
```

Uruchom bota i panel:

```bash
npm start
```

Panel lokalnie: http://localhost:3000

Zaloguj się przez Discord. Wybierz serwer, na którym masz uprawnienie Administrator lub Zarządzanie serwerem i na którym bot jest obecny.

## 4. Konfiguracja panelu

- **System ticketów:** wybierz kategorię, rolę supportu, kanał logów i kanał panelu. Zapisz ustawienia, a następnie użyj `/ticket-panel` na serwerze — bot opublikuje panel na wybranym kanale.
- **Konkursy:** ustaw kanał logów, a konkurs utwórz komendą `/giveaway`. Czas podawany jest w minutach.
- **Autorola:** wybierz rolę. Bot musi mieć rolę wyżej w hierarchii niż rola do nadawania.
- **Powitania:** wybierz kanał i wpisz tekst; dostępne zmienne to `{user}` oraz `{server}`.
- **Invite logger:** wybierz kanał logów. Do odczytu zaproszeń bot wymaga uprawnienia Manage Server. Discord nie zawsze pozwala ustalić zaproszenie (np. vanity URL).
- **Embeds:** sekcja „Wyślij embed” pozwala wybrać kanał, kolor, tytuł i opis.

Komendy administracyjne:
- `/ticket-panel`
- `/giveaway nagroda czas zwyciezcy`
- `/embed kanal tytul opis kolor`

## 5. Hosting 24/7

Na hostingu/VPS ustaw zmienne środowiskowe z pliku `.env`, uruchom `npm install`, `npm run deploy` (przy pierwszym wdrożeniu) i `npm start`. Ustaw `DASHBOARD_URL` na publiczny adres HTTPS panelu i dodaj identyczny callback URL w Developer Portal. Folder `data/` musi być trwały i zachowany pomiędzy restartami — zawiera bazę danych oraz sesje panelu.

Nie uruchamiaj dwóch instancji tego samego bota na raz, bo mogą się dublować zadania konkursów.

## Uwagi

- Bot musi mieć włączony intent Server Members, aby działały autorola i powitania.
- Invite logger działa najlepiej, gdy bot ma dostęp do zaproszeń i jest uruchomiony bez przerw. Przy pierwszym starcie buduje cache zaproszeń.
- Panel WWW używa sesji SQLite. W produkcji koniecznie ustaw mocny `SESSION_SECRET`, HTTPS i nie udostępniaj panelu osobom nieuprawnionym.
- `data/` i `.env` są ignorowane przez Git.
