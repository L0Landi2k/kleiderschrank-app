# Tuckly (Kleiderschrank-App) – Hinweise für Entwickler und KI-Agenten

Virtueller Kleiderschrank für iOS und Android (Expo SDK 58, React Native 0.88, TypeScript, Expo Router).
App-Name: **Tuckly** (Store-Titel „Tuckly: Smarter Kleiderschrank“). Wo die App sich selbst nennt, steht „Tuckly“; „Kleiderschrank“ nur als Wort für den Schrank.
Bundle-ID/Package = `de.tuckly.app` (seit 15.12.2026, in Play angelegt, nie mehr ändern). Expo-Slug, Scheme `kleiderschrank` und Repo bleiben.
Quell-Sprache der UI ist Deutsch (übersetzt in 8 weitere Sprachen, siehe „Mehrsprachigkeit“). Code-Bezeichner Englisch, Kommentare Deutsch.

## Expo hat sich geändert – nicht aus dem Gedächtnis arbeiten

APIs von Expo, Reanimated (v4), Gesture Handler (v3) und Expo Router ändern sich mit jeder Version.
Vor der Nutzung einer API die Typdefinitionen/README in `node_modules/<paket>` lesen.

## Befehle

```bash
npx tsc --noEmit        # Typprüfung – muss fehlerfrei sein
npx jest                # Unit-Tests (Domänenlogik)
npx expo start          # Dev-Server (Expo Go)
npx expo export -p web  # Web-Build (für schnelle Sichtprüfung)
npm run build:bgworker  # Freisteller-Worker neu bauen (nach Änderungen in tools/bgworker)
npm run build:extension # Chrome-Erweiterung bauen (extension/dist), Typprüfung: npm run typecheck:extension
cd server && npm test   # Backend-Integrationstests (Worker lokal mit D1/R2)
```

## Architektur

- `src/domain/` – reine Logik ohne React/Expo: Typen (`types.ts`), Stammdaten und deutsche Labels (`catalog.ts`),
  Farblogik (`color.ts`), Outfit-Engine (`outfitEngine.ts`). Hier gehören Unit-Tests hin.
- `src/store/` – Zustand-Stores: `wardrobe.ts` (Teile, Outfits, Trage-Log, Stilprofil; persistiert), `settings.ts` (KI-Zugang).
- `src/services/` – Seiteneffekte: `ai/` (Claude-Aufrufe), `background/` (Freistellen per WebView-Worker),
  `storage/` (Dateien, Key-Value, Keystore), `garmentPipeline.ts` (Foto → Entwurf → Teil).
- Outfit-Studio: Jedes Teil wird einmal per Bild-KI dem Studio-Modell angezogen (`src/services/studio/fit.ts`, Warteschlange)
  und im Worker freigestellt (`src/domain/fitMask.ts`: Unterschied zum Basisbild). Ebenen liegen deckungsgleich auf dem
  Basisbild (`assets/studio/`, bzw. persönliches Modell) und werden in `FittedCanvas` kombiniert. Neues Basisbild = neu anpassen.
  Am eingebauten Modell prüft Sonnet jede neue Anpassung einmal gegen das Produktfoto (`src/domain/fitCheck.ts`, Art `fit-check`,
  zählt in `PER_ITEM_CAPS.fits`); bei klarem Fehler (Länge, Schnitt, Details) genau eine Neuanpassung mit Korrektur, übernommen nur, wenn eine zweite Prüfung sie besser findet. Persönliches Modell: keine Prüfung (Bilder nur an Google).
  Angepasst wird nur bei Bedarf (`src/domain/fitDemand.ts`): sofort die ersten 20 Teile (gemischt), kürzlich getragene, Favoriten, Teile in
  Outfits/Plänen, heute vorgeschlagene (`fitSoon` auf „Heute“) und zur Saison getragene; alles andere beim ersten Gebrauch. Heute-Karte ohne
  Ebenen wartet auf die laufende Anpassung (Collage), statt ein bezahltes Foto zu starten (`previewComing`).
- Ladezeiten: Heute-Karten zeigen das Outfit sofort aus den Studio-Ebenen (`FittedPreview`), das Anprobe-Foto blendet danach
  darüber, auf der ersten Karte erst nach 2,5 s Verweilen (`src/domain/autoTryOn.ts`), höchstens ein automatisches Foto am Tag (danach Knopf „Echt anziehen“),
  Pause nach 5 Tagen ungesehen (< 3 s), Tippen schaltet wieder ein, Probezeit immer automatisch (`useTryOn.auto`); nie bezahlt vorab rendern (Kontingent/Kosten). Studio passt je 3 Nachbarteile vorab an (einmal je Teil, nach kurzem Verweilen).
  Verbindungsanzeige `src/services/network/quality.ts` + `src/domain/netQuality.ts`: Probe `/v1/net/probe`, Server meldet
  `x-ks-upstream-ms` (Rechenzeit Bilddienst), Anzeige `ConnectionNotice`/`ConnectionHint` nur bei langsam/offline/ausgelastet.
- Anlässe: eingebaute und eigene laufen als `OccasionRule` durch dieselbe Engine (`src/domain/occasions.ts`): Formalität,
  eingeschlossene Anlässe, Ausschlüsse/Wünsche als Begriffe, Taschengröße. Nie direkt `OCCASION_INFO[id]` mit gespeicherten
  Kennungen indizieren, sondern `resolveOccasion`/`useOccasions` nutzen.
  Eigener Anlass in eigenen Worten (`src/domain/occasionRead.ts` App **und** Server, `src/services/ai/readOccasion.ts`): Haiku übersetzt den Text
  einmal in Regeln (Art `occasion-read`, alle Stufen, Tageszähler), sonst `guessOccasion` mit der Wortliste des Kalenders; Editor zeigt Beispiele
  aus dem eigenen Schrank mit „Lockerer/Schicker“, Regler unter „Feineinstellung“. `muted` = nur gedeckte Farben, dunkle Schuhe bevorzugt.
  `once` = nur dieses Mal: Zur Auswahl und für den Kalender immer `useCurrentCustoms`/`currentOccasions`, zum Auflösen von Kennungen `customOccasions`.
- Aufbau der fünf Reiter: **Schrank** (`WardrobeScreen`, Umschalter `ViewSwitch` Teile | Outfits | Check, Deep-Link `/?view=items|outfits|check`) · **Heute** ·
  **Studio** · **Planer** (`src/components/planner/PlannerScreen.tsx`: eine Zeitleiste getragen/heute/geplant aus `src/domain/timeline.ts`, Koffer, Serie) · **Profil**.
  Eigene Seiten: `/diary` (Tagebuch mit Kalender), `/numbers` („Schrank in Zahlen“), `/gaps` („Was dir fehlt“), `/shelf` („Schrank pflegen“, Teil für Teil),
  `/shelf?tab=laundry|archived` (Listen). Der Check bündelt Pflege, Wäsche, „Was dir fehlt“, Zahlen und Aussortiertes.
- Profil (`src/components/profile/`): `StyleCard` („Mein Stil“, Quiz), `OccasionTiles` (alle unter `/occasions`, dort auch der Kalender-Schalter), darunter
  Listen aus `SettingRow`; jede Einstellung ist eine Seite `/settings/<bereich>` (`SettingsScreen`, Bereich in `PAGES` eintragen). Entwickler-Bereich
  `DevArea` am Ende, frei nach 7× Tippen auf die Version.
- Farbe je Thema: `tones` in `src/theme/index.ts` (closet Salbei, today Creme, tryOn warmes Grau, plan Blaugrau, style Terrakotta; bewusst gedeckt), Bausteine
  `ToneCard`, `ToneIcon`, `ToneHead`, `Ring`, `PieceRow` in `src/components/tone.tsx`. Hauptknopf bleibt schwarz, Reiterleiste neutral. Keine Farbwahl für Nutzer.
- Rotation (`src/domain/rotation.ts`): Ladenhüter-Timer, Archiv (`archivedAt`, wiederherstellbar). Schrank, Vorschläge und Studio
  arbeiten mit `useActiveGarments()`; nur Tagebuch, Detail und `/shelf` sehen Aussortiertes.
- Wertschätzung (`src/domain/resale.ts`): Preis wird gerechnet (Neupreis × Zustand × Markenstufe), die KI liefert beim Erkennen
  Zustand, Markenstufe und geschätzten Neupreis. Für Teile mit Marke sucht Haiku mit Websuche einmal den echten Neupreis
  (`src/domain/newPrice.ts`, `src/services/pricing`); Schlüssel = Marke + Art + Damen/Herren, auf dem Server für alle
  zwischengespeichert (`server/src/prices.ts`). Keine Abfrage beim Nutzer.
- Gewohnheit (`src/domain/habit.ts`): Trage-Serie, Wochenübersicht, „Schrank in Zahlen“ und Nachtragen werden nur aus Trage-Log und
  Bestand gerechnet (kein eigener Speicher). Anzeige: Feld im Kopf von „Heute“ (`TodayHead`), Serie im Planer, Zahlen im Schrank → Check und `/numbers`.
- Monatsrückblick (`src/domain/monthRecap.ts`, `src/components/recap/`, Route `/recap/JJJJ-MM`): nur aus Trage-Log und Bestand gerechnet;
  Stufen leer/dünn/voll, keine Geldbeträge im teilbaren Teil. Hinweis in der ersten Monatswoche (`recapSeen` im Schrank-Store).
- Koffer packen (`src/domain/trip.ts`, `src/services/trip`, Store `src/store/trips.ts` = eigener Schlüssel `trips-v1`, Routen `/trip`):
  Kapsel aus der Outfit-Engine je Reisetag, Wetter am Ziel (Open-Meteo, bis 16 Tage, sonst Jahreszeit), Packliste mit Extras.
  Mehrere Orte (`Trip.stops`, `src/domain/tripStops.ts`): Wetter je Ort, am Wechseltag vorsichtige Mischung (`legs` für die Anzeige).
  „Für alle Fälle“ (`src/domain/tripReserve.ts`): möglicher Regen/Kälte, die die Kapsel nicht abdeckt → höchstens 2 begründete Reserve-Teile (`reserveIds`).
  Koffer von Hand ändern (`src/domain/tripEdit.ts`, `src/components/trip/PieceSheet.tsx`): Teil tauschen (freie Wahl aus dem ganzen Schrank, ganze Reise oder
  nur ein Tag), nicht mitnehmen, zusätzlich einpacken, an einem Tag tragen, Rückgängig. Eigene Wahl = `TripDay.pins`/`Trip.extraIds` und übersteht jede
  Neuberechnung; Herausgenommenes = `excludedIds`. Mütze, Schal, Brille … (`src/domain/tripAccessories.ts`, `accessoryIds`) kommen nach Wetter und
  Farbe aus dem Schrank dazu, nicht über die Outfit-Engine; nur was fehlt, steht auf der Checkliste.
  Was am Abreisetag noch in der Wäsche ist (`useTripLaundry`), wird in Packliste und Auswahl gekennzeichnet, aber nie gesperrt.
  Reise teilen (`src/domain/tripShare.ts`, App **und** Server, ohne KI): Buchungslink/-text aus Booking.com, Airbnb & Co. über `/share`
  (`isTripShare` → Seite auf dem Gerät laden, Daten aus URL-Parametern/JSON-LD, Ort per Open-Meteo-Suche) → `/trip/new?prefill=<JSON>`
  (immer über `sanitizeTripPrefill`, Formular zum Bestätigen). Im Formular „Aus Buchung übernehmen“ (`TripImport`): Text/Link einfügen oder
  mit Abo Screenshot → Haiku (Art `trip-read`, Modell fest, Tageszähler). Weitergeleitete Buchungsmail mit schema.org-Reservierung →
  `trip_inbox` (Migration 0018, nur Ort + Daten, 30 Tage) → Karte auf `/trip` (`MailTripCards`).
- Einstieg: Einwilligung → Willkommen mit Schranktyp (`EmptyWardrobe`) → kurze Tour über die fünf Reiter (`src/domain/tour.ts`, `src/components/tour/AppTour.tsx`
  im Reiter-Layout; einmal, `profile.tourSeen`, erneut über Profil → „Kurze Tour ansehen“). Hooks nie hinter einen frühen Rücksprung setzen.
- „Heute“: Kopf-Karte `TodayHead` (Tag, Wetter bzw. „Ort festlegen“, Serie oder abends „Heute | Morgen“, Stylistin), Anlässe, dann höchstens eine Karte
  (Reise > Rückblick > einmalige Angebote bzw. bei neuen Nutzerinnen Stil-Quiz), damit das erste Outfit ohne Scrollen sichtbar bleibt. Outfit-Karte: Collage in
  voller Breite mit Knopf „Anprobieren“, solange es nichts Angezogenes gibt (`useTryOnIdle`), sonst geteilt; Prozent-Marke öffnet „Warum dieser Vorschlag?“. Unter dem Outfit
  nur Heute tragen, Daumen, Merken und „Mehr Optionen“ (morgen, Studio, teilen, neue Vorschläge); unten rechts im Bild bleibt Platz für „Freunde fragen“.
- Stil-Lernen (`StylePrefs`, `applyFeedback` in `outfitEngine.ts`): Signale = Daumen, Getragen (jeder Weg über `logWear`, mit Temperatur),
  gespeicherte Outfits, „Weniger davon“ (`lessOf`), Stil-Quiz (acht Bildpaare, `src/domain/styleQuiz.ts` → `readPicks`, Bilder `assets/quiz/` KI-erzeugt: Stilfragen mit gleichen Farben, Farbfragen mit gleichem Schnitt;
  Startwerte `seedFromQuiz`, Wiederholen ersetzt sie).
  Gelernt: Teil, Farbpaar, Einzelfarbe, Stil-Tag, je Anlass Teil + Formalität, je Teil Wohlfühl-Temperatur; Halbwertszeit 120 Tage.
  Löschen eines Trage-Eintrags/Outfits nimmt das Gelernte zurück (`ref`). Stil-Wörter in `styleWords.ts` (= bevorzugte KI-Tags).
  Anzeige: „Warum dieser Vorschlag?“ in `SuggestionCard`, Seite „Mein Stil“ (`/style`), Quiz `/style-quiz`; Stil-Chat bekommt `styleProfileLines`.
- Cloud-Sicherung (`src/domain/backup.ts`, `src/services/backup`, `src/store/backup.ts`, Server `server/src/backup.ts`): nur im Backend-Modus,
  freiwillig; Zustand + Bilder (ohne Originale/Masken) inkrementell, Schutz vor Überschreiben mit leerem/kleinerem Schrank,
  Handywechsel über Wiederherstellungscode (Vorschau per `/v1/backup/peek`). Nach Einlösen ist das alte Handy „abgemeldet“
  (`isSignedOut()`): dann keine Server-Aufrufe und kein neues Konto im Hintergrund. Neue persistierte Stores in die Sicherung aufnehmen.
- Stil-Chat (`src/domain/styleChat.ts`, `src/services/ai/styleChat.ts`, Route `/chat`): Art `style-chat`, Modell fest `STYLE_CHAT_MODEL`
  (Server erzwingt Modell, `max_tokens` und Größe), Kontingent `styleChat` in `plans.ts`; Antwort-IDs immer über `sanitizeAnswer`.
- Bestellmails (`server/src/mail.ts`, `mailText.ts`, `src/domain/mailImport.ts`, `src/components/mail/`, Route `/mail-import`): persönliche
  Adresse je Konto, Worker-`email()`-Handler (Cloudflare Email Routing, braucht eigene Domain; aus, solange `MAIL_DOMAIN` leer ist).
  Mail wird nie gespeichert; JSON-LD oder Haiku liefern nur Indizes für Bilder/Links. Teile landen im Shop-Eingang (`source='mail'`)
  und erst nach Bestätigung über `enqueueQuickImport` mit `preset` im Schrank. Produktseite in `Garment.sourceUrl` (nur über `safeSourceUrl`).
- Native Module der APK-Runde 0.2.0 (`expo-sharing`, `expo-calendar`, `react-native-view-shot`) nur über die geschützten Lader in
  `src/services/shareIn`, `shareImage`, `calendar` (nie oben importieren); Teilen in die App (Android-Intent, iOS-Share-Extension mit App-Group `group.de.tuckly.app`) über
  `src/app/+native-intent.ts` → `/share`: Bild → Anprobe/Schrank, Shop-Link → Bild aus der Seite, sonst Screenshot wählen.
  Shop-Anproben ohne Merken räumt `src/domain/shopRetention.ts` nach 30 Tagen weg (gemerkte bleiben).
  Kalender liest nur (READ_CALENDAR), Termine bleiben auf dem Gerät und gehen nie an die KI (`src/domain/calendarOccasion.ts`: Wortliste,
  Erledigungen wie „kaufen“ zählen nicht, Freizeit an Werktagen bestimmt nicht den ganzen Tag). Immer auch den Schalter `calendarHints` prüfen.
  Neue native Module = Versionssprung in `app.json` (runtimeVersion = App-Version), sonst bekommen alte APKs ein inkompatibles OTA.
- Benachrichtigungen (`src/services/reminders`): lokal über `expo-notifications`, nur über `lib()` laden (ältere installierte
  Apps haben das native Modul nicht und bekommen den Code trotzdem per Update).
- Browser-Erweiterung (`extension/`, Chrome MV3): Rechtsklick im Shop → Server-Eingang (`server/src/inbox.ts`, eigenes `kx_`-Token,
  darf nur senden) → App holt ab (`src/services/shop/inbox.ts`) → `startShopTryOn`. Passform aus Shop-Text: `src/domain/shopFitText.ts`
  (ohne KI). Produktangaben aus dem Eingang immer über `sanitizeShopProduct` (`src/domain/shopInbox.ts`).
- Shop-Anprobe (`src/services/shop/tryOn.ts`, Route `/shop`): Screenshot oder Produktbild (Browser-Erweiterung über
  `startShopTryOn({ imageUri, product })` bzw. `/shop?image=…&product=<JSON>`) → ein Claude-Aufruf (`shop-check`: Teil, Shop-Angaben,
  Urteil gegen `wardrobeDigest`) → Anprobe mit passenden eigenen Teilen. Gemeinsamer Typ `ShopProductInfo` in `src/domain/shopProduct.ts`,
  lokale Kennzahlen (kombinierbar, Ähnliches) in `src/domain/shopCheck.ts`.
- Partner verknüpfen („Partner & Familie“, Haushalt): Regeln in `src/domain/household.ts` (App **und** Server), Server `server/src/household.ts`
  (Migration 0014, Wege `/v1/household…`, Schalter `HOUSEHOLD_ENABLED = "0"` schaltet ab). Höchstens zwei Erwachsene, Einladung per Code
  (7 Tage, einmal). Einladen und im Schrank des anderen bauen/vorschlagen/abstimmen braucht `partner` (Abo, Server prüft); beitreten,
  teilen und Vorschläge annehmen ist kostenlos. Jede Person lädt ihren geteilten Schrank selbst hoch (`<konto>/share/…` in R2: nur
  freigestellte Bilder + Angaben fürs Outfit, kein Preis/Tagebuch/Marke; persönliches Modell und Ebenen nur mit `shareModel`).
  App: `src/services/household` (Abgleich, Schrank des Partners im Cache, Vorschläge), Store `household-v1` (Zwischenspeicher, bewusst
  nicht in der Sicherung), `src/components/household/` (Routen `/household`, `/household/outfit`, `/household/wardrobe`).
  „Passend zu mir“ = `pairScore`/`rankPairs` (Förmlichkeit + Farben, ohne KI); Anzeige über `Look`/`LayerStack` (Modell nur, wenn alle
  Ebenen da sind, sonst Collage). Fremde Daten vom Partner immer über `sanitizeSharedWardrobe`. Kein eigener Reiter: eine Zeile im Profil,
  neuer Vorschlag als Karte auf „Heute“ (geht Reise/Rückblick/Serie vor).
- Freunde, Gruppen, Outfit-Fragen (an, Mitteilungen noch aus, Stand und Schritte in `docs/freunde.md`): Regeln und Texte `src/domain/friends.ts` (App **und** Server),
  Wortfilter `wordFilter.ts`, Server `server/src/friends.ts` (Migration 0025, `/v1/friends…`), Antwortseite ohne App `friendsPage.ts` (`/f/<link>`, `/i/<code>`,
  HTML ohne Skript, über tuckly.de weitergereicht von `site/worker.ts`), Push `push.ts` (Expo). Eine Frage = 1–4 Outfits (`Ask`): eins → Herz oder „Lieber anders“
  (nie Daumen runter), mehrere → A–D wählen; Empfänger = Freunde, Gruppen und/oder Link; nach 7 Tagen gelöscht. Direkt Gefragte sehen nur ihre Antwort,
  Gruppen alles, das steht vor dem Senden da. Verbinden nur per Einladung oder Anfrage in einer gemeinsamen Gruppe, Gruppen nur mit Zustimmung; Partner zählt als Freund.
  Hochgeladen werden nur freigestellte Teile, das eigene Modell nur bei ausdrücklicher Wahl (`modelView`). Pflicht für die Stores: Regeln, Wortfilter, Melden, Blockieren,
  Prüfung binnen 24 Std. (Workflow „Server: Meldungen“, 3 Meldungen verbergen von selbst). App: `src/services/friends` (Abgleich, Postausgang ohne Netz),
  Store `friends-v1` (nicht in der Sicherung), `src/components/friends/` (Routen `/friends…`), Einstieg `Today.tsx` (tagsüber `FriendsField` im Kopf statt der Serie, abends `FriendsTeaser` als Karte, `AskFriendsButton` im Outfit-Bild),
  `openAskFriends(looks)`. Schalter `FRIENDS_ENABLED`/`FRIENDS_TESTERS`, `PUSH_ENABLED`; die App zeigt Einstiege nur bei `useFriendsEnabled()`.
- Familie und Kinderprofile: Stufe `family` (`plans.ts`: `FAMILY`, `childProfilesFor`, `familyPriceEur`, Store-Produkte `family[2-4]_monthly|yearly`
  mit `children`) gilt für beide Erwachsenen im Haushalt (`withFamilyPlan` in `server/src/auth.ts`, `User.sharedFrom`; eigene Mengen je Person,
  gemeinsames Kostenkonto in `creditStatus`). Kinderprofile (Premium 1, Familie 1–4 je nach `users.family_children`): Regeln in
  `src/domain/children.ts` (App **und** Server): Stückliste mit Größe und Wärmeklasse, `growthCheck` („Mitwachsen“), `childPackList`
  (Familien-Koffer), `mergeFamilyDocs`. Server `server/src/family.ts` (Migration 0015, `/v1/family`, ein Dokument je Haushalt bzw. Konto mit `rev`,
  409 = in der App zusammenführen; Schalter `FAMILY_ENABLED = "0"`). App: `src/services/family`, Store `family-v1` (nicht in der Sicherung),
  `src/components/family/` (Routen `/household/child/…`). Kein Foto, kein Konto, keine KI für Kinder. Sichtbar nur im Zusammenhang: Abschnitt
  „Kinder“ auf „Partner & Familie“, `PersonSwitcher` im Schrank und Packkarte im Koffer erscheinen erst, wenn es Kinder gibt.
- Baby-Modus (aus bis zur ärztlichen Prüfung): `src/domain/babyDress.ts` = feste Tabellen (Schlafen nach Raumtemperatur mit TOG, draußen nach
  gefühlter Temperatur, Trage/Autositz/Kinderwagen, Hitze/Kälte), nie KI, jede Empfehlung mit Grund, Prüfhinweis und Quelle; keine Empfehlung bei
  „Frühgeboren, Fieber oder krank“. Anzeige `BabyCard` im Kinderprofil nur im ersten Lebensjahr und nur, wenn `/v1/family` `baby: true` meldet
  (`BABY_ENABLED = "1"` oder Konto in `BABY_TESTERS`; Prüf-Konten bekommen ein Kinderprofil und „Beispiel-Baby anlegen“). Regeln nur nach
  Rücksprache mit der Kinderärztin ändern; keine Heilversprechen, das Wort „Baby“ nur dort, wo es ein Baby gibt.
- Marktplatz (ausgeschaltet bis genug Nutzer): Regeln, Gebühren (10 % + 0,50 € vom Verkäufer) und Fristen der Treuhand in
  `src/domain/market.ts` (App **und** Server), Matching nur in der App (`src/domain/marketMatch.ts`). Server: `server/src/market.ts`
  (Inserate, Kauf, Reklamation, Sperren, Zeitjob alle 15 Min.) + `server/src/stripe.ts` (Stripe Connect, Geld liegt nie bei uns).
  Schalter: `MARKET_ENABLED = "1"` in `server/wrangler.toml` (oder Konto-IDs in `MARKET_TESTERS`); die App zeigt Einstiege nur,
  wenn `/v1/market/status` „enabled“ meldet. Für echte Zahlungen fehlen noch die Secrets `STRIPE_SECRET_KEY` und `STRIPE_WEBHOOK_SECRET`.
- Freundinnen-Abstimmung + Einladungsbonus (aus bis zum Store-Start): Regeln in `src/domain/polls.ts` (App **und** Server), Server
  `server/src/polls.ts` (Migration 0009): `/v1/polls`, öffentliche Seite `/p/<id>` (HTML ohne Skript, Bilder `/p/<id>/img/<n>`,
  Stimme per Formular, Cookie + IP-Bremse), Ablauf im Zeitjob (7 Tage, dann Bilder/Stimmen weg), Einladungscode `/v1/referral`
  (Bonus = Extra-Anproben `bonusTryOns` in `quota.ts`, erst ab 5 erkannten Teilen und 24 Std. Kontoalter, einmal je Gerät; Einladende
  höchstens 10-mal über den Lebenszeit-Zähler `referralCredits`, nie über die löschbaren `referrals`-Zeilen zählen). Teilen-Text zeigt
  die App vor dem Senden, Einladungscode nur per Schalter. Hochgeladen werden nur
  freigestellte Teil-Bilder + Collage-Positionen (`src/domain/collage.ts`). App: `src/services/polls`, `src/components/poll/`, Routen `/poll`.
  Schalter: `POLLS_ENABLED = "1"` (oder `POLLS_TESTERS`) **und** `LEGAL_IMPRINT_URL` + `LEGAL_PRIVACY_URL` gesetzt (sonst Status aus mit
  `reason: legal_missing`, `/p/*` = 503); Secret `POLL_IP_SECRET` für die IP-Hashes. Die App zeigt Einstiege nur, wenn `/v1/polls/status` „enabled“ meldet.
- Store-Fertigkeit (APK 0.3.0): Einwilligung beim ersten Start (`src/domain/legal.ts`, `src/store/consent.ts` = `consent-v1`, bewusst nicht
  in der Sicherung; `CONSENT_VERSION` hochzählen, wenn der Umfang wächst), Körperfoto-Einwilligung erst im Studio (`BodyPhotoConsent`),
  Profil → Datenschutz/Rechtliches, KI-Bilder tragen `AiBadge` (Kennzeichnung + Melden per Mail). Rechtstexte auf tuckly.de (`LEGAL_URLS`).
  Absturzberichte `src/services/crash` (Sentry, aus ohne `EXPO_PUBLIC_SENTRY_DSN`, Schalter im Profil), Abo-Kauf `src/services/purchases`
  (RevenueCat, aus ohne `EXPO_PUBLIC_REVENUECAT_*_KEY`; Konto-ID = `app_user_id`, Server übernimmt TRANSFER). Beide nur über geschützte
  Lader. Store-Builds: Workflow `store-build.yml` + `eas.json` Profil `production`; Schritte für Konten/Schlüssel in `docs/store-release.md`.
- Rechtstexte (Entwürfe) in `legal/` (Datenschutz, Nutzungsbedingungen, Impressum, Store-Datenschutzangaben). Neue Daten, neuer
  Dienstleister oder längere Speicherung = im selben PR `legal/datenschutz.de.md`, `privacy.en.md` und `store-datenschutzangaben.md` anpassen.
- Landingpage (`site/`, Worker `tuckly-site`, Workflow `site.yml`): Startseite + Warteliste (`site/worker.ts`, Tabelle `waitlist` in derselben D1,
  Migration 0012), Rechtsseiten werden aus `legal/*.md` gebaut (`/datenschutz`, `/nutzungsbedingungen`, `/impressum`, `/konto-loeschen`).
  Live auf tuckly.de (indexiert). Besucherzählung ohne Cookies im Worker (`site/visits.ts`, Tabelle `site_visits`, Migration 0020, `run_worker_first`),
  Bericht per Workflow „Website: Besucherzahlen“ (`tools/site-stats/report.mjs`); Google Analytics (G-FSN78MWDBR, Google-Signale) nur nach „Alle akzeptieren“ im Banner (`site/src/consent.js`). Blog (`/blog`, früher `/ratgeber` → 301 in `worker.ts`): Markdown mit Kopf (title, description, date,
  category, image, imageAlt) in `site/src/blog/`, Bilder `site/src/img/blog/<slug>/` (WebP, `tools/blog/bild.mjs` = Gemini), Datum in der
  Zukunft = geplant (site.yml baut täglich), Prüfung `node tools/blog/pruefen.mjs`, PRs „Blog: …“ nur mit Blog-Dateien merged `blog-publish.yml` selbst (Bilder aus `bilder.json`); Redaktion/Plan/Wochenaufgabe in `marketing/redaktion/`,
  Social-Pakete in `marketing/social/`. Seiten, Sitemap, RSS und BlogPosting-JSON-LD baut `site/build.mjs`; FAQ der Startseite steht dort als Liste `FAQ` (HTML + FAQPage). Bewegung in
  `site/src/motion.js` (kein Inline-Skript, CSP bleibt streng). Nur fertige Funktionen bewerben. Details `site/README.md`.
- Store-Grafiken: Screenshots aus der echten App per `tools/screenshots/` (README dort), Ablage `store/screenshots/ios-6.9/de-DE/` und
  `fastlane/metadata/android/de-DE/images/` (auch Icon 512 und Feature-Grafik). App-Icon = Bügel „5 Symmetrisch“ (Dez 2026).
- `src/components/` – wiederverwendbare UI (`ui.tsx`, `ProductCard.tsx`, `GarmentImage.tsx`).
- `src/theme/` – Design-Tokens. Keine festen Farben/Abstände in Screens, immer Tokens.
- `src/app/` – nur Routen (Expo Router). Logik gehört nicht in Routen-Dateien.
- `src/domain/plans.ts` – Abo-Stufen, Preise und Kontingente; einzige Quelle für App **und** Server.
  Kostenlose Stufe ist dauerhaft (keine Testphase mehr): 40 Teile, 50 Aufnahmen auf Lebenszeit, 1 Vorschlag am Tag nach Jahreszeit
  (kein Live-Wetter), Kostprobe 3 Shop-Fotos + 2 Anproben. Alles andere sind Abo-Funktionen (`PLAN_FEATURES`, `planHas`): Server prüft
  mit `requireFeature`/`KIND_FEATURE` (`quota.ts`), App mit `hasFeature`/`useFeature` und zeigt `FeatureGate` (ganze Seite), `PlusRow`
  (Zeile) oder `MoreWithPlus` (Heute). Neue Abo-Funktion = dort eintragen, nie nur in der App sperren. Gratis-Probezeit im Store
  (14 Tage, RevenueCat `period_type: TRIAL` → `users.store_trial`): Abo-Funktionen mit kleinen Mengen (`STORE_TRIAL_LIMITS`,
  `limitsFor`), volle Mengen ab der ersten Zahlung. Kostenkonto ohne Abo: `freeLifetimeUsd`. `trialExpired` gibt es nur noch als
  Sperre für Massen-Anmeldungen von einer Adresse. Solange es noch keine Käufe gibt: `AUTO_TRIAL_DAYS = "14"` (wrangler.toml) gibt
  neuen Konten dieselbe Probezeit ohne Store (`introTrial`, endet von selbst in der kostenlosen Stufe); mit RevenueCat auf "0". Einmalige Mengen gelten je Gerät (`inheritLifetimeCounters`).
- `server/` – Backend (Cloudflare Worker + D1 + R2): anonyme Konten, KI-Proxy mit Kontingenten, RevenueCat-Webhook,
  Cloud-Sicherung. Tests: `cd server && npm test`. Deploy über `.github/workflows/server.yml`.
  Die App nutzt es, sobald `EXPO_PUBLIC_API_URL` gesetzt ist (`src/services/backend`, `src/store/account.ts`);
  neue KI-Aufrufe brauchen eine Art (`x-ks-kind`) und ggf. die Teil-ID (`x-ks-ref`), sonst lehnt der Server ab.
- Kostenschutz (`server/src/guard.ts`, Migration 0011): jeder KI-Aufruf (auch Neupreis, Bestellmails) läuft über `guardBegin` →
  Anfragebremse je Konto/IP, Ausgabendeckel in USD je Konto (Tag/Monat), für alle Testkonten (Tag) und global (Tag = Notbremse,
  Warnung an `ALERT_WEBHOOK_URL`). Vorab wird die Kosten-Obergrenze reserviert, danach auf echte Kosten korrigiert. Anfragen werden
  geprüft (`validateClaude`/`validateGemini`: erlaubte Felder, keine Server-Werkzeuge/Betas, `max_tokens`, Bild-/Textmenge);
  neue Felder in App-Anfragen dort freischalten. Grenzwerte: Standard im Code ← `GUARD_CONFIG` ← zur Laufzeit `/v1/admin/guard`
  (Workflow „Server: Kostenschutz“); Entwickler-Konten `GUARD_DEV_ACCOUNTS`/`devAccounts`; Not-Aus `paused`, Override `enabled: false`.
  Kostenkonto: Über die Lebenszeit darf ein Konto höchstens `trialLifetimeUsd` + `creditShare` × Nettoerlös kosten (Nettoerlös aus dem
  RevenueCat-Webhook: `price` × (1 − Steuer − Provision), Erstattungen negativ, je Ereignis-ID einmal; Mindestwert = ein Zeitraum des
  aktuellen Abos; von Hand über `/v1/admin/plan` mit `creditUsd`). Stand eines Kontos: `GET /v1/admin/guard?user=u_…`.
- Kennzahlen (`src/domain/metrics.ts` App **und** Server, `server/src/metrics.ts`, Migration 0019, App `src/services/metrics`): anonyme Schritte
  (`track`/`trackOnce`/`useTrackSeen`, Namen nur aus `APP_EVENTS`, Unterart nur feste Kennungen) → `POST /v1/metrics`; Meilensteine leitet
  `startMetricsWatch` aus den Speichern ab; Dienste ohne Speicher-Import melden über `services/metrics/bus`. Server zählt aktive Tage (`/v1/me`)
  und Abo-Ereignisse (RevenueCat-Webhook). Schalter „Nutzung anonym auswerten“ (`consent.usageStats`). Auswertung `GET /v1/admin/metrics`
  (JSON, `format=md|html`, ohne Test- und Altkonten: vor `METRICS_SINCE` angelegt, Entwickler-Konto, Sandbox-Testkauf, Prüfer-Code), Schwellen in `evaluateKpis`; Workflow „Kennzahlen täglich“ legt den Bericht auf den Zweig `kennzahlen`.
  Neuer Schritt im Trichter = in `APP_EVENTS` eintragen (sonst verwirft der Server ihn). Neue Funktion = eigener Schritt (Store/Dienst: `track` aus `bus`).
  „Nutzung im Detail“ (`buildUsage`): Funktionen je Nutzerin (`metric_use`, Migration 0026), KI-Arten, Bilder/Teile je Nutzerin (`IMAGE_KINDS`),
  nah am Limit (≥ 80 %, gleiche Rechnung wie die App über `quotaList` in `quota.ts`, plus Kostenkonto), Zeit bis zum Schritt.
- Tragweise (`src/domain/styling.ts`, ohne KI): Hemd rein/raus nach Förmlichkeit (Anlass-Mitte, sonst Mittel der Teile) und Machart
  (`Garment.tuck` aus der Erkennung), Sakko zu nur förmlich, Leinenhemd locker gekrempelt; nie etwas erfinden (kein Gürtel, keine Schuhe, die nicht angezogen sind).
  Anprobe: wo kein Teil sitzt, bleibt die Basiskleidung (`basewearRule` in `src/services/studio/prompt.ts`), ohne Schuhe barfuß.
  Studio-Rückansicht nur, wenn ein getragenes Teil ein Rückseitenfoto (`Garment.back`) hat; persönliches Modell von hinten gern mit Foto von hinten.
  Anprobe: `stylingPrompt` als Notiz, Schlüssel `stylingKey` (rein und raus je eigenes Bild). „Drüber“ beschreibt die
  Reihenfolge der Lagen statt einer Verneinung, Hemden sind zugeknöpft (`buttonUp`). Das vorige Foto nur umzubearbeiten verschlechtert Gesicht und Stoff nach wenigen Tauschen: immer neu erzeugen.
  Prüfung „drüber“ (`src/domain/tryOnCheck.ts`, App **und** Server): Gemini Flash schaut im Hintergrund auf den Taillen-Ausschnitt (Art `try-on-check`);
  ist der Bund zu sehen, einmal kostenlos nur den Saum im Foto korrigieren (`HEM_FIX_PROMPT`; neu erzeugen wiederholt den Fehler; Art `try-on-redo`, eigener Zähler, höchstens halb so viele wie Anproben). Nur Google, nie Claude (Einwilligung). Studio: Oberteil-Ebene endet an der Bundlinie
  (`tuckLine`), Hose liegt darüber (`tuckedOrder`); Umschalter „Reingesteckt/Drüber“ gilt je Oberteil (bleibt beim Hosentausch).
- Umziehen im Studio: Das Modell behält das bisherige Teil an, bis die neue Ebene da ist (`wornWhileFitting`, `studioStore.shown`), die Anprobe behält
  das letzte Foto (`TryOnPanel` `lastUri`) und startet nach einem Tausch erst nach 1,2 s. Netz- und Dienstfehler (`isTemporary`) werden wiederholt und
  halten die Warteschlange an, stehen aber nie als `fittedError` am Teil (sonst kostet jede Kombination ein Foto).
  Begriffe überall gleich: „Vorschau“ (Ebenen), „Echt anziehen“ (Anprobe-Foto), „Heute tragen“; Rückansicht über den Umschalter „Vorn | Hinten“.
- Studio-Bühne: Modell und Outfit stehen freigestellt vor einer Kulisse (`src/domain/studioScene.ts`: Morgenlicht = Start, Ankleide, Abend, Spiegel,
  Ruhige Wand, „Passend“ nach Look und Uhrzeit, nie der Spiegel; `profile.studioScene`; Bilder `assets/studio/stage/`, Modelle `assets/studio/cut-*.webp`,
  Körperrahmen in `src/services/studio/stage.ts`). Neues Basisbild = auch neue `cut-*`-Datei. `StudioStage` (Kulisse, Schatten), `StageRail` (Kulisse,
  Modell), `ScenePicker`, `ModelPicker`, `CategoryTray` (Plätze + Teile, beim Oberteil „Über der Hose | In der Hose“; unter 700 pt Höhe zugeklappt), `LookDone` (Abschluss-Bild nach dem Speichern). Alles auf dem Gerät, ohne KI.
  Abdeckungen in Ebenen tragen Deckkraft 254 (`COVER_ALPHA` in `fitMask.ts`, Stoff immer 255) und werden in `studioCut.ts` zu Löchern: Ebenen nie skalieren
  oder verlustbehaftet speichern. Ältere Ebenen ohne `marked` stellt `canMark`/`enqueueFit` kostenlos neu frei. Persönliches Modell und Anprobe-Foto löst
  `personMatte.ts` vom Grund (Foto: grobe Form aus U²-Net-p, dann `placeOnModel`, weil Fotos 3:4 und Modelle 9:16 sind); klappt das nicht, bleibt der graue Studiogrund ohne Kulissenwahl. `FittedCanvas` zeigt das zusammengelegte Bild und blendet beim Wischen den fertigen Look mit dem Nachbarteil ein (nie die Basiskleidung).
- Marken (`src/domain/brands.ts`): Erkennung sucht Etikett/Pflegeetikett/Logo/Knöpfe und bekommt die Schrankmarken als Hinweis; unsichere
  Marke landet als `brandGuess` (Vorschlag), nicht als `brand`. Etikett-Foto (`src/services/labelScan.ts`) nur auf Wunsch, Art
  `garment-analysis` am selben Teil. Der feste Erkennungs-Prompt ist per `cache_control` zwischengespeichert.
- Prüfer-Zugang (`server/src/review.ts`, `src/components/account/RedeemCode.tsx`): Store-Prüfer dürfen weder kaufen noch Testphasen nutzen →
  Profil → Abo → „Code einlösen“ (`POST /v1/redeem`) schaltet Premium für 30 Tage frei (+ einmalig Kostenrahmen). Im Repo nur der SHA-256
  (`REVIEW_CODE_SHA256` in `server/wrangler.toml`), der Code selbst steht nur in Play Console „Anmeldedaten“ bzw. App-Review-Notizen.
- Neue Store-Fassungen: „Store: neue Fassung bei Bedarf“ (`store-auto.yml`, abends) baut und verteilt an Play-Test und TestFlight, wenn sich native Teile,
  `app.json` oder Icon ändern (`tools/store/fingerprint.mjs`); `store-sync.yml` + `tools/store/sync.mjs` melden die wirklich verfügbare Fassung an
  `/v1/admin/store-releases` (Migration 0024). App: `src/domain/storeRelease.ts`, `StoreUpdateBanner` („Neue Version verfügbar“, nicht bei OTA). Öffentliche Freigabe nur von Hand.
- Pilottest: Tester-Code (gleiches Feld „Code einlösen“, `redeemTester` in `review.ts`, `TESTER_CODE_SHA256`/`TESTER_UNTIL`/`TESTER_MAX`) setzt `users.tester_until`
  = Premium ohne kleine Probe-Mengen, fester Kostenrahmen `testerLifetimeUsd` (guard.ts), Testkäufe ändern nur die Stufe. Fehlermeldungen: `src/domain/feedback.ts`,
  `server/src/feedback.ts` (Migration 0022, `POST /v1/feedback`), App Profil → „Fehler melden oder Idee schicken“, mit Tester-Zugang zusätzlich der Griff am
  rechten Rand (`FeedbackHandle`, nimmt den Bildschirm auf). Workflow „Feedback“ legt alles auf den Zweig `feedback` (MELDUNGEN.md + Bilder, ohne Verlauf).
- Modell-Wechsel (`avatars`) zählen bei Abos je Kalenderjahr (`quotaPeriod`). Nach einem Wechsel passt `resumeFits` nur neue und die
  meistgetragenen Teile sofort neu an (`src/domain/refitPlan.ts`), den Rest beim ersten Gebrauch im Studio. Gleiche Qualität, nur später.
- Abo-Angebote (`src/domain/offers.ts`, Kauf `src/services/purchases`, Anzeige `src/components/account/OfferCards.tsx`): Jahresabo-Wechsel
  nach Monat 1 und 3 (11 Monate zum Jahrespreis, Karte auf „Heute“ einmal je Stufe, `profile.yearlyOfferSeen`), Rückkehr 1,99 € ab 30 Tagen
  nach Abo-Ende, Kündigungsangebot im RevenueCat Customer Center (`react-native-purchases-ui`, nur über geschützten Lader, ältere APKs ohne
  Modul gehen in die Store-Verwaltung). Store-Angebots-Kennungen `STORE_OFFER_IDS`; ohne Angebot im Store bleibt alles unsichtbar.
  Gratismonate (`server/src/rewards.ts`, Migration 0016): Eingeladene (Store-Angebot `einladung`), Einladende bei erster Zahlung der Freundin
  (höchstens 10, laufendes Abo per RevenueCat-API verlängern, sonst `gift_until` = Plus mit Probe-Mengen), Partner beim kostenlosen Beitritt
  (einmal je Gerät). Schalter `REFERRAL_GIFT_MONTH`. Einrichtung: `docs/store-release.md` Abschnitt 2a.
- Zusatzkäufe (`src/domain/extras.ts`, Server `server/src/extras.ts`, Migration 0020, Anzeige `src/components/account/ExtrasSection.tsx`):
  verbrauchbare Einmalkäufe `pack_tryons_20` (2,99 €, `bonusTryOns`), `pack_avatar_change` (9,99 €, `bonusAvatars`), Gutscheine
  `gift_plus_3m|gift_plus_12m|gift_premium_12m` (Code `TG-…`, Einlösen über `/v1/redeem`, Store-Abo geht vor). Buchung per RevenueCat-Webhook
  je Transaktion einmal, Erstattung nimmt zurück. Schalter `PACKS_ENABLED`/`GIFT_ENABLED` (oder `EXTRAS_TESTERS`), `/v1/me` meldet `extras`.
- Automatische Freischaltung (`src/domain/rollout.ts`, `server/src/rollout.ts`): Zeitjob misst täglich aktive Konten (`users.last_seen_at`,
  30 Tage) und aussortierte, unverkaufte Teile (`for_sale`, App meldet die Zahl beim Schrank-Abgleich); Marktplatz ab 5.000 an 7 Tagen in Folge
  + 1.000 Teile → Laufzeit-Schalter `rollout_state` + Nachricht (ohne Stripe-Secrets nur Nachricht). `ROLLOUT_AUTO = "0"` = nur melden,
  Stand/von Hand: `/v1/admin/rollout`. `marketEnabledFor` ist dadurch async.
- „Was dir fehlt“ (`src/domain/wardrobeGaps.ts`, `src/components/gaps/`, Route `/gap/<id>`): 13 Basics mit KI-Beispielbildern (`assets/gaps/`, immer mit
  „Beispielbild“), Outfits mit eigenen Teilen (`gapLooks`), Bild je Schranktyp (`gapImage`). „Habe ich schon“/„Kein Interesse“ = `profile.gapsHidden`, Merken = `profile.gapsSaved`.
  Anzeige im Schrank → Check und auf `/gaps`.
- Shop-Partner (Affiliate, aus): Regeln, Feed-Zuordnung und Prüfung `src/domain/partners.ts` (App, Server **und** Import), Server `server/src/partners.ts`
  (Migration 0023), täglicher Import `tools/partners/import.mjs` (Workflow „Partner-Feeds“, Secret `PARTNER_FEEDS`), App `src/services/partners`,
  `OfferList`. Schalter `PARTNERS_ENABLED`/`PARTNERS_TESTERS`, sonst automatisch ab 1.000 aktiven Konten und einem Partner mit Produkten. Regeln: Angebote
  beeinflussen nie, was fehlt; jede Karte trägt „Anzeige“; Reihenfolge ohne Provision; keine Schrankdaten oder Konto-IDs an Shops, Bilder nur über
  den eigenen Server. Keine echten Shop-Namen, Logos oder Produkte zeigen, solange es keinen Vertrag gibt. Einrichtung: `docs/shop-partner.md`.
- Wäsche (`src/domain/laundry.ts`, ohne KI): Nach dem Tragen fehlt ein Teil 5 Tage (`profile.laundryDays`: 3/5/7) in Vorschlägen: Hemd, Shirt, Kleid, Sportsachen nach 1×, Strick und
  Hosen nach 3×, Jeans nach 5×; Sakko, Mantel, Schuhe, Taschen nie. Gerechnet aus Trage-Log (+ Plänen ab heute), am Trage-Tag selbst bleibt alles stehen.
  Korrektur: `cleanAt` („Ist wieder sauber“) und `laundryAt` („In die Wäsche“). An die Engine als `unavailableIds` (`laundryOn`): neuer Aufrufer von
  `suggestOutfits` = Wäsche mitgeben; kleiner Schrank füllt aus der Wäsche auf (Hinweis auf der Karte). Koffer: Stand am Abreisetag (`packablePool`).
  Mehrfach vorhanden (`Garment.quantity`, `src/domain/quantity.ts`, Zähler „Anzahl“ in den Details eines Teils, keine Abfrage beim Hinzufügen): pausiert erst,
  wenn alle Exemplare in der Wäsche sind; `price` gilt je Stück, Summen über `paidFor`.
  Liste und Waschrhythmus unter `/shelf?tab=laundry`, Tropfen auf der Kachel im Schrank.
- Kostproben (`src/domain/tasters.ts`, `useTaster`): kostenlose Stufe darf je einmal ohne KI-Kosten erster Koffer, drei Vorschläge an einem Tag,
  eine Woche planen; Schrankwert gerundet ab 15 Teilen. `FeatureGate taster=…` öffnet die Seite, solange die Kostprobe läuft.
- Hinweise (`src/domain/nudges.ts`, `src/domain/personalNudges.ts`, `src/services/reminders/nudges.ts`): 14 lokale Arten (Probezeit-Ende, Reise,
  Termin, Wetterumschwung, Kinder, Serie, Rückblick, Lieblingsteil lange nicht getragen, neues Teil, Saisonwechsel, Jahrestag, Wochenstart, Jahresabo,
  Kostprobe), persönlich mit Ort, Teilnamen, Look für morgen (`tomorrowLook` = erster Vorschlag wie auf „Heute → Morgen“) und Kindernamen; je Art
  mehrere Textvarianten über `variant(id, …)`. Höchstens 1 am Tag/4 in der Woche, nie 21–7 Uhr, 3 ungeöffnete einer Art → seltener, je Art im Profil
  abschaltbar (`nudgeOff`; „Kinder“ nur sichtbar mit Kinderprofilen). Baby-Hinweis nur mit Baby-Schalter und ohne Empfehlung in der Meldung.
  Erlaubnis wird erst nach dem ersten Getragen/gespeicherten Outfit erfragt (`ReminderOffer`).
- Freiwillige E-Mail (`src/domain/marketingMail.ts`, Server `server/src/marketing.ts` + `marketingText.ts` (Mailtexte in 9 Sprachen), Migration 0020,
  Profil → Erinnerungen → „Neuigkeiten per E-Mail“): nur mit ausdrücklicher Einwilligung + Double-Opt-in (Bestätigen per Knopf auf `/m/confirm`),
  Abmelden über `/m/unsub` (auch List-Unsubscribe-One-Click) oder in der App = Adresse gelöscht. Täglicher Zeitjob: Rückhol-Mail ab 30 Tagen nach
  Abo-Ende, sonst nach 30 Tagen ohne App; höchstens alle 60 Tage, insgesamt 3. Versand über Brevo (Secret `BREVO_API_KEY`, aus ohne Schlüssel);
  `WINBACK_OFFER = "1"` nennt das Rückkehr-Angebot erst, wenn es im Store eingerichtet ist.

## Mehrsprachigkeit

- Sprachen: de (Quelle), en, fr, es, it, nl, pl, pt, tr. Sprache = Wahl im Profil, sonst Gerätesprache, sonst Englisch.
  Steht für die ganze Laufzeit fest (Wechsel = Neustart); `index.ts` lädt `src/i18n/setup` vor allem anderen.
- Jeder sichtbare Text über `t('Deutscher Text', { platzhalter })` bzw. `tp(n, 'Ein Teil', '{count} Teile')` aus `@/i18n`
  (in `src/domain/` relativ `'../i18n'`, weil der Server mitliest). Erstes Argument immer ein Stringliteral. Datum/Zahl mit `locale()`.
- Nicht übersetzen: IDs, Schlüssel, KI-Prompts, Suchbegriffe zum Abgleich. Gespeicherte Werte nie mit übersetzten Texten vergleichen.
- Neue Texte: `ANTHROPIC_API_KEY=… node tools/i18n/translate.mjs` ergänzt fehlende Übersetzungen in `src/i18n/locales/*.json`;
  `node tools/i18n/check.mjs` (läuft auch in Jest) prüft Vollständigkeit und Platzhalter.
- KI-Texte für die Nutzerin: System-Prompt + `aiLanguageNote()` (`src/i18n/ai.ts`).
- Store-Texte: `store/listing.de.json` → `node tools/i18n/store.mjs` erzeugt `store.config.json` (App Store) und `fastlane/metadata/android`.
  iOS-Berechtigungstexte je Sprache in `assets/locales/` (wirken erst mit neuem Build).

## Regeln

- **Beide Plattformen von Anfang an:** keine plattformspezifischen Annahmen, Safe-Areas beachten (`Screen` aus `ui.tsx`),
  Touch-Ziele ≥ 44 pt, keine festen Bildschirmgrößen. Plattformunterschiede über `.web.ts`/`.native.ts`-Dateien oder `Platform.select`.
- **Expo-Go-kompatibel bleiben:** nur Bibliotheken, die in Expo Go enthalten sind. Neue native Module nur nach Absprache.
- **Geheimnisse:** API-Schlüssel niemals einchecken oder ins Bundle legen. Zugang läuft über `src/store/settings.ts`
  (Keystore) oder den Proxy in `/server`.
- **Web muss lauffähig bleiben** (dient als Testplattform): keine nur-nativen Aufrufe ohne `.web`-Variante.
- Bilder von Kleidungsstücken sind transparente, eng beschnittene PNGs; Darstellung immer über `GarmentImage`.
- Interaktive Elemente bekommen `testID` und `accessibilityLabel`.
- Der React Compiler ist aktiv: keine manuellen `useMemo`/`useCallback` nötig, Komponenten rein halten.
