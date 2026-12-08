# BSG Orga – Baba Shrimp Gang

Das Orga-Tool der Band: Aufgaben verteilen, Termine mit Zu- und Absagen, Songs und Setlists, Notizen und Links. Jedes Mitglied hat einen eigenen Login und einen eigenen Bereich mit seinen Aufgaben.

- **Oberfläche:** React + Vite, gehostet auf **GitHub Pages**, als App auf dem Handy installierbar (PWA)
- **Login und Datenbank:** **Supabase** (Gratis-Tarif)

Die App läuft später unter: **https://danielloos36.github.io/bsg-orga/**

---

## Einrichtung (einmalig, ca. 15 Minuten)

### 1. Supabase-Projekt anlegen

1. Auf [supabase.com](https://supabase.com) mit GitHub anmelden.
2. **New project** wählen, als Name z. B. `bsg-orga` eingeben und ein Datenbank-Passwort vergeben. Das Passwort sicher aufbewahren; für die App wird es nicht gebraucht.
   Als Region **Central EU (Frankfurt)** wählen.
3. Etwa eine Minute warten, bis das Projekt bereit ist.

### 2. Datenbank einrichten

1. Im Supabase-Projekt links **SQL Editor** und dann **New query** öffnen.
2. Den kompletten Inhalt von [`supabase/schema.sql`](supabase/schema.sql) hineinkopieren und auf **Run** klicken.
3. Die Meldung „Success. No rows returned“ heißt, dass es geklappt hat.
4. Danach genauso mit **New query** die Updates in Reihenfolge ausführen:
   - [`supabase/update-2-anhaenge-diskussion.sql`](supabase/update-2-anhaenge-diskussion.sql): Anhänge, Diskussion bei Terminen, @-Erwähnungen, Checklisten
   - [`supabase/update-3-material.sql`](supabase/update-3-material.sql): Bereich „Material“ mit Ordnern und Papierkorb
   - [`supabase/update-4-email.sql`](supabase/update-4-email.sql): Benachrichtigungen per E-Mail (danach Abschnitt „E-Mails einrichten“)
   - [`supabase/update-5-projekte-themen-kommentare.sql`](supabase/update-5-projekte-themen-kommentare.sql): Projekte, Themen für Aufgaben, Anstupsen, Kommentare bearbeiten und Reaktionen

> **Updates bei einer bestehenden Installation:** Kommt eine neue `update-…sql`-Datei dazu, nur diese eine Datei einmal im SQL Editor ausführen. Die bestehenden Daten bleiben erhalten.

### 3. Login-Einstellungen

Unter **Authentication → URL Configuration**:

- **Site URL:** `https://danielloos36.github.io/bsg-orga/`
- Unter **Redirect URLs** zwei Einträge hinzufügen:
  - `https://danielloos36.github.io/bsg-orga/**`
  - `http://localhost:5173/**` (für die lokale Entwicklung)

Unter **Authentication → Sign In / Providers → Email** ist „Confirm email“ standardmäßig an. Neue Mitglieder bekommen dann eine Bestätigungsmail. Das kann so bleiben.

> **Wichtig:** Sobald alle Bandmitglieder registriert sind, unter **Authentication → Sign In / Providers** die Option **„Allow new users to sign up“** ausschalten. Dann kann sich niemand Fremdes mehr registrieren, auch wenn er den Link kennt. Für neue Mitglieder kurz wieder einschalten.

### 4. Zugangsdaten holen

Zwei Werte kopieren:

- **Project URL**, z. B. `https://abcdefgh.supabase.co`: steht unter **Project Settings → Data API** oder auf der Projekt-Startseite über den Button **Connect**. Alternativ selbst zusammensetzen: Die Projekt-ID steht in der Adresszeile des Browsers (`supabase.com/dashboard/project/<projekt-id>`), die URL ist dann `https://<projekt-id>.supabase.co`.
- **Publishable key** (beginnt mit `sb_publishable_…`): steht unter **Project Settings → API Keys**. Ältere Projekte heißen ihn **anon public key**.

Diese beiden Werte dürfen öffentlich sein. Geschützt sind die Daten durch die Zugriffsregeln (Row Level Security) im SQL-Setup. Den `service_role`- bzw. Secret-Key **niemals** verwenden oder ins Repo legen.

### 5. GitHub einrichten

1. Im Repo auf GitHub unter **Settings → Secrets and variables → Actions** über **New repository secret** zwei Secrets anlegen:
   - `VITE_SUPABASE_URL` mit der Project URL
   - `VITE_SUPABASE_ANON_KEY` mit dem anon/publishable Key
2. Unter **Settings → Pages** bei **Source** die Option **GitHub Actions** auswählen.
3. Den Code auf `main` pushen. Die Action **„Deploy auf GitHub Pages“** baut die App und veröffentlicht sie. Den Fortschritt siehst du im Tab **Actions**; nach etwa einer Minute ist die App online.

> GitHub Pages ist im Gratis-Account nur für **öffentliche** Repos verfügbar. Das ist unkritisch: Im Code stehen keine Geheimnisse, und die Banddaten liegen nur in Supabase.

### 6. Loslegen

Link an die Band schicken, alle registrieren sich mit Name, E-Mail und Passwort, fertig.
Auf dem Handy: Link öffnen, dann **„Zum Home-Bildschirm“** (iPhone: Teilen-Menü in Safari) bzw. **„App installieren“** (Android/Chrome).

---

## E-Mails einrichten (einmalig, ca. 15 Minuten)

Benachrichtigungen per E-Mail laufen über [Resend](https://resend.com). Gratis sind 3.000 Mails im Monat und 100 pro Tag.

1. Bei **resend.com** ein Konto anlegen.
2. **Domains → Add Domain** wählen, `babashrimpgang.de` eintragen und die angezeigten DNS-Einträge beim Anbieter der Domain hinzufügen (dort, wo die Website verwaltet wird). Danach in Resend auf **Verify** klicken. Ohne bestätigte Domain verschickt Resend nur Mails an die eigene Adresse.
3. **API Keys → Create API Key** wählen (Berechtigung „Sending access“) und den Schlüssel `re_…` kopieren.
4. Im Supabase **SQL Editor** ausführen und dabei den eigenen Schlüssel einsetzen:
   ```sql
   select vault.create_secret('re_DEIN_SCHLUESSEL', 'resend_api_key');
   ```
   Der Schlüssel liegt dann verschlüsselt in Supabase und taucht nirgends im Code auf.
5. In der App unter **Profil → Benachrichtigungen** auf **Test-Mail schicken** tippen.

Absender und App-Adresse lassen sich bei Bedarf so ändern:
```sql
update private.settings set value = 'BSG Orga <orga@babashrimpgang.de>' where key = 'email_from';
```

Jedes Mitglied stellt im **Profil** selbst ein, wie es benachrichtigt wird:
- pro Art (Erwähnung, Aufgabe zugeteilt, Kommentare, erledigt, neuer Termin) **sofort**, im **Tagesüberblick** oder **nur in der App**
- die Uhrzeit für den Tagesüberblick
- eine **Ruhezeit**, in der keine Sofort-Mails kommen
- auf Wunsch nur Mails für Benachrichtigungen, die man noch nicht in der App gesehen hat

---

## Funktionen

| Bereich | Was geht |
|---|---|
| **Start** (dein Bereich) | Deine offenen Aufgaben, nächste Termine, fehlende Zu-/Absagen, von dir verteilte Aufgaben |
| **Aufgaben** | Liste mit Status (Offen / In Arbeit / Erledigt), zuständiger Person, Fälligkeit, Kommentaren und Anhängen. Filter nach Person und Status. Optional einem Termin zugeordnet |
| **Termine** | Proben, Gigs, Deadlines und Sonstiges als Liste oder Monatsansicht. Zusage / Vielleicht / Absage pro Mitglied. Pro Termin: „Wer macht was?“ (Aufgaben), Anhänge und eine Diskussion |
| **Diskussion & Kommentare** | `@Name` erwähnt jemanden (die Person bekommt eine Benachrichtigung). Mit **Liste** entsteht eine Checkliste (`- [ ] Punkt`), die alle abhaken können. Aus einem Kommentar lässt sich direkt eine Aufgabe machen |
| **Anhänge** | Fotos und PDFs an Aufgaben, Terminen und Notizen. Fotos werden vor dem Hochladen automatisch verkleinert. Nur für eingeloggte Mitglieder sichtbar |
| **Songs** | Songliste mit Status (Idee / In Arbeit / Spielbereit), Tonart, BPM, Dauer, Link und Notizen |
| **Setlists** | Aus Songs zusammenstellen, Reihenfolge ändern, Gesamtdauer, mit einem Gig verknüpfen, Druckansicht |
| **Material** | Alle Band-Dateien in Ordnern: Songs, Demos, Pressefotos, Logos & Artwork, Rider & Technik, Verträge & Dokumente. Eigene Unterordner, alle Dateitypen, Fotos in Originalqualität, Audio direkt abspielen, Suche über alles, Herunterladen. Gelöschtes liegt 30 Tage im Papierkorb |
| **Notizen** | Pinnwand für Kontakte, Technik, Links (Drive, Dropbox …), mit Kategorien und Anheften |
| **Benachrichtigungen** | Glocke oben rechts, wenn dir jemand eine Aufgabe zuteilt, dich erwähnt, kommentiert, deine Aufgabe erledigt oder einen neuen Termin anlegt |

Alle Mitglieder sind gleichberechtigt: Jeder darf alles anlegen, ändern und löschen. Ausnahmen: Zu-/Absagen setzt jeder nur für sich selbst, und Kommentare kann nur die Person löschen, die sie geschrieben hat.

---

## Design

Das Branding liegt in [`brand/`](brand/) (Logos, Schriften, Stylesheet). Die App nutzt:

- **Farben:** Pink `#DD9DBE`, Black `#090C06`, Creme `#FAF2BD`, Bordeaux `#67002D`, Blue `#BBD8FA`, definiert als CSS-Variablen oben in [`src/styles.css`](src/styles.css)
- **Schriften:** Bowlby One für Überschriften, Space Grotesk für Text, direkt aus `brand/2_Fonts` eingebunden
- **Logo:** [`src/components/Logo.jsx`](src/components/Logo.jsx), erzeugt aus `brand/1_Logo/svg/BSG_Logo_black.svg`. Die Farbe ist frei wählbar.
- **App-Icons:** aus [`public/icon.svg`](public/icon.svg). Nach einer Änderung mit `npm run icons` neu erzeugen.

---

## Lokal entwickeln

```bash
npm install
cp .env.example .env.local   # Supabase-URL und Key eintragen
npm run dev                  # → http://localhost:5173/bsg-orga/
```

`npm run build` erzeugt die fertige Seite in `dist/`.

### Projektstruktur

```
brand/              Original-Branding (Logos, Fonts, Stylesheet)
public/             App-Icons, Favicon
src/
  lib/              Supabase-Client, Login-Status, Hilfsfunktionen
  components/       Wiederverwendbare Teile (Navigation, Formulare, Logo …)
  pages/            Die einzelnen Seiten
  styles.css        Komplettes Styling
supabase/schema.sql Datenbank-Tabellen, Zugriffsregeln, Benachrichtigungs-Trigger
supabase/update-*.sql  Spätere Erweiterungen der Datenbank (in Reihenfolge ausführen)
.github/workflows/  Automatisches Deployment auf GitHub Pages
```

---

## Gut zu wissen

- **Pausiertes Projekt:** Supabase pausiert Gratis-Projekte nach etwa 7 Tagen ohne jede Nutzung. Die App zeigt dann Ladefehler. Lösung: im Supabase-Dashboard auf **Restore project** klicken. Wird die App regelmäßig genutzt, passiert das nicht.
- **Passwort vergessen:** Den Link aus der E-Mail auf **demselben Gerät** öffnen, auf dem er angefordert wurde.
- **Große Dateien (Material):** Im Gratis-Tarif darf eine Datei max. 50 MB groß sein. Mit dem Pro-Tarif lässt sich das unter **Storage → Settings → Upload file size limit** hochsetzen (z.B. auf 1 GB für WAVs und Videos).
- **Kein Backup der Dateien:** Supabase sichert Dateien nicht automatisch. Was im Papierkorb endgültig gelöscht wird, ist weg. Wichtige Originale zusätzlich woanders aufbewahren.
- **Band-Links:** Website, Shop und Instagram stehen in [`src/lib/links.js`](src/lib/links.js). Sobald der Shop online ist, dort die Adresse eintragen.
- **Speicherplatz:** Der Gratis-Tarif hat 1 GB für Anhänge, eine Datei darf max. 50 MB groß sein. Wie viel belegt ist, steht in Supabase unter **Storage**.
- **E-Mail-Limit:** Supabase verschickt im Gratis-Tarif nur wenige Mails pro Stunde (Bestätigung, Passwort-Reset). Für eine Band reicht das. Wenn alle sich gleichzeitig registrieren, kann es kurz haken.
