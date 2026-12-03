# Chrome-Erweiterung „An Kleiderschrank-Anprobe senden“

Rechtsklick auf ein Produktbild in einem Online-Shop → das Teil landet im Eingang des eigenen Kontos,
die App holt es ab und startet die Anprobe (`src/services/shop/inbox.ts`).

- `src/extract.ts` läuft nach dem Klick auf der Produktseite (JSON-LD, Open Graph, Passform-Textstellen, Lage des Bilds).
- `src/product.ts` macht daraus `ShopProductInfo`; Passform über `src/domain/shopFitText.ts` (ohne KI).
- `src/background.ts` Kontextmenü, Bild laden (direkt → Ausschnitt des sichtbaren Tabs → Server lädt die Adresse), senden.
- `src/popup.ts` Kopplung mit dem Code aus der App (Profil → Browser-Erweiterung).
- Server: `server/src/inbox.ts` (`/v1/extension/*`, `/v1/inbox`).

```bash
KS_API_URL=https://… npm run build:extension   # → extension/dist + extension/kleiderschrank-anprobe.zip
npm run typecheck:extension
```

Installieren zum Testen: `chrome://extensions` → Entwicklermodus → „Entpackte Erweiterung laden“ → `extension/dist`
(oder den Inhalt der ZIP-Datei). Die ZIP baut `.github/workflows/extension.yml` mit der Repo-Variable `API_URL`
und hängt sie an das Release „prototyp“.

Rechte: `contextMenus`, `activeTab` (Seite nur nach Klick lesen), `scripting`, `storage`, `notifications`.
Zugriff auf Bild-Server der Shops ist nur optional; ohne ihn greift der Bildausschnitt.
