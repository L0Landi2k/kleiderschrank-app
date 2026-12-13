# Landingpage tuckly.de

Statische Seite + Warteliste als Cloudflare Worker `tuckly-site` (Workers Assets). Deploy bei jedem Push auf `main`
mit Änderungen in `site/` oder `legal/` (`.github/workflows/site.yml`).

- `src/index.html` – Startseite (Platzhalter `<!--LOGO-->`, `<!--FORM:…-->`, `<!--FOOTER-->`, `<!--ROBOTS-->` füllt `build.mjs`).
- Rechtsseiten werden aus `legal/*.md` gebaut: `/datenschutz`, `/nutzungsbedingungen`, `/impressum`, `/en/privacy`, `/en/terms`;
  `/konto-loeschen` aus `src/konto-loeschen.md` (von Google Play verlangt). Platzhalter `[[…]]` werden gelb markiert.
- Warteliste: `worker.ts` → Tabelle `waitlist` (Migration `server/migrations/0012_waitlist.sql`, gleiche D1-Datenbank wie das Backend).
  Einwilligungstext steht im Formular (`build.mjs`) und als Version in `worker.ts` (`CONSENT`); bei Textänderung beide anpassen.
  Bremse: 5 Eintragungen je IP-Hash und Stunde, Honigtopf-Feld. Schalter `WAITLIST_ENABLED` in `wrangler.toml`.
  Liste ansehen: `npx wrangler d1 execute kleiderschrank --remote --command "SELECT email, created_at FROM waitlist WHERE unsubscribed_at IS NULL"`.
- Bilder in `src/img/` stammen aus `tools/screenshots/raw/` (780 px, WebP).
- Blog: `src/blog/<slug>.md` → `/blog/<slug>/`, Übersicht `/blog/`, Feed `/blog/feed.xml`. Kopf: `title`, `description` (110–165 Zeichen),
  `date` (Zukunft = erscheint an dem Tag, der Workflow baut täglich 05:15 UTC), `category`, `image`, `imageAlt`, optional `updated`.
  Bilder als eigene Zeile `![Alt](/img/blog/<slug>/x.webp "Unterschrift")`. Vorschau geplanter Artikel: `BLOG_DRAFTS=1 node site/build.mjs`.
  Bilder erzeugen: `tools/blog/bild.mjs`, Qualitätsprüfung: `tools/blog/pruefen.mjs`, Redaktionsregeln: `marketing/redaktion/LEITFADEN.md`.
  Alte `/ratgeber/…`-Adressen leitet `worker.ts` per 301 auf `/blog/…` um.
- Lokal: `node site/build.mjs`, dann `cd site && npx wrangler d1 migrations apply kleiderschrank --local && npx wrangler dev`.

Vor dem Livegang auf tuckly.de: Impressum/Datenschutz ohne `[[…]]` und geprüft, Brevo eingerichtet (Secret `BREVO_API_KEY`, `BREVO_LIST_ID` und `BREVO_DOI_TEMPLATE_ID` in `wrangler.toml`; Bestätigung landet auf `/warteliste-bestaetigt/`), dann im
Erledigt (13.12.2026): Workers → tuckly-site → Domains „tuckly.de“ + „www.tuckly.de“ (INWX-Park-Einträge gelöscht), Redirect Rule
der Zone „www → tuckly.de“ (301, Query bleibt), `SITE_INDEX: '1'` im Workflow (robots.txt mit Sitemap, sitemap.xml).
