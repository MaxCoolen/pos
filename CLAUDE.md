# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # start Vite dev server at http://localhost:5173
npm run build    # tsc -b && vite build (type-check first, then bundle)
npm run preview  # serve the dist/ build locally
npx tsc -b       # type-check only (plain `tsc --noEmit` checks NOTHING: root tsconfig only has references)
npm run electron:dev   # Vite + Electron window (the foodtruck runs the Electron build on a Windows touchscreen laptop)
npx supabase functions deploy mollie   # deploy the Mollie Edge Function
```

There is no test runner configured. Validate changes with `npx tsc -b` then `npm run build`.

## Reliability rules (this is a till: it must never fail)

- **Offline-first.** The device is the source of truth; Supabase is backup + reporting. Products, categories, cart, parked carts and recent transactions are persisted in localStorage so the till starts and sells without internet.
- **Every sale goes into the outbox first** (`pos-pending-sync`, `useTransactieStore`) and is removed only after header *and* lines are confirmed. Writes are idempotent (client-generated ids + `upsert ... ignoreDuplicates`), so retries never double-book. Sync runs on start, every 30 s and on `online`.
- **Pin payments** go through the Supabase Edge Function `supabase/functions/mollie` (no local server). It requires a logged-in user whose user id (uuid, not e-mail: e-mails can be claimed by a new sign-up) is in the `POS_TOEGESTANE_GEBRUIKERS` secret, comma-separated; empty = nobody (fails closed); the Mollie key lives only in the `MOLLIE_API_KEY` secret. Payments are created with an Idempotency-Key. "Annuleren" cancels on the terminal; if that is not confirmed the app keeps polling. A "handmatig afronden" fallback always exists.
- During a pin payment the modal cannot be closed by clicking the backdrop.

## Two modes (`src/lib/modus.ts`)
- **kassa** — Electron (or a browser opened once with `?kassa=1`; `?kassa=0` resets). Selling, payments, per-employee carts, outbox sync.
- **beheer** — any normal browser (Vercel project "pos-kip", auto-deploys from GitHub). Only Rapportages, Productbeheer, Instellingen; no BetalingModal, no employee select, no refunds. Transactions are read from Supabase (`laadPeriode`, paginated in pages of 1000 — never rely on a single select, Supabase caps rows at 1000) and refreshed live via a realtime channel on `transactions`.

## Beheer-data rule (`src/lib/beheer.ts → schrijf()`)
Products, categories, discounts, employees, promotions and shared settings have **Supabase as the single source of truth**. Every mutation writes to Supabase FIRST and only updates the local cache on success; offline or failed writes are refused with a toast (`useMeldingStore` / `<Meldingen />`). Never add optimistic local writes for this data. Local caches are refreshed on start, on `online`, on `visibilitychange` and every 15 min (`App.tsx → laadBeheerData`). Device-only settings (theme, sound, customer display, terminal id) stay local and are never synced.

## Single hidden store
There is no store/vestiging UI. All Supabase rows still carry a `store_id` (RLS: `user_owns_store`), so `App.tsx → bepaalVestiging()` silently picks the user's oldest active store (or creates "Foodtruck" on first login) and keeps it in `useAppStore.currentStoreId` + `pos-device-store`. There is no day-closing (dagafsluiting) feature; revenue overviews live on the Rapportages page.

## Architecture

### Stack
React 18 + Vite 6, TypeScript (strict), Zustand 5, TailwindCSS 3 (`darkMode: 'class'`), Lucide React icons, `qrcode.react` for QR codes on receipts.

### Routing
No router library. `useAppStore.huidigePagina` (type `Page`) drives which page renders. `App.tsx` renders the active page conditionally inside `<main>`. Adding a page requires: a new `Page` union member in `src/types/index.ts`, a new menu entry in `Sidebar.tsx`, and a new conditional render in `App.tsx`.

### State — Zustand stores (`src/store/`)

| Store | Persisted | Purpose |
|---|---|---|
| `useAppStore` | partial (sidebar collapsed state only) | active page, sidebar toggle |
| `useProductStore` | ✓ v4 (local copy) | product catalogue, synced from Supabase |
| `useCategorieStore` | ✓ v4 (local copy) | categories (name, hex color, sort order) |
| `useKortingStore` | ✓ v1 | discounts (3 types: stapel / gratis / percentage) |
| `useCartStore` | ✓ `pos-cart` v2 | one cart per employee (device-local). `items` = active employee's cart; others in `geparkeerd`. Follows `usePersoneelStore.activeMedewerkerId` via a subscription at the bottom of the file |
| `useTransactieStore` | ✓ `pos-transacties` (35 days) | transactions, outbox sync, refund logic |
| `useBetalingStore` | ✗ session | payment modal open/closed |
| `usePersoneelStore` | ✓ v2 + migrate | employees (naam, initialen, kleur, rol) |
| `useInstellingenStore` | ✓ | business info, logo (base64), receipt layout, dark mode |
| `useBewaardWinkelwagenStore` | ✓ `pos-bewaarde-carts` | parked carts (device-local only) |

**Selector rule:** Zustand selectors must return stable references — never sort/transform inside a selector. Use `useMemo` for derived data. Creating a new array or object inside a selector causes an infinite render loop.

### Discount calculation (`src/utils/kortingBerekening.ts`)
Two exported pure functions:
- `berekenKortingen(items, kortingen)` → `{ regels, totaal }` — aggregate discount per rule (used in totals panel and checkout)
- `berekenItemKortingMap(items, kortingen)` → `Map<productId, amount>` — per-product discount (used for strikethrough prices in cart rows)

Both functions apply the same date/active guards and support all three discount types. Keep them in sync when changing discount logic.

### Payment flow
`Cart` → `BetalingModal` (opens via `useBetalingStore.openModal`). The modal has internal `scherm` state cycling through: `methode → contant|pin|cadeaubon → bon`. The `bon` screen shows `BonView` with a 10-second countdown; "Ja" prints via `window.print()` with a dynamically injected `<style>` that sets `@page` size. After payment, `voegTransactieToe` is called and the cart is cleared.

### kg vs. stuk products
`product.prijsType === 'kg'` signals weight-based pricing. In the cart, `CartItem.aantal` stores **kg as a decimal** (e.g. `0.5` for 500 g). The numpad buffers raw grams as a string and converts on every keypress: `updateAantal(id, parseInt(gramBuffer) / 1000)`. Display converts back: `Math.round(aantal * 1000) + ' g'`. The `totaal()` function (`prijs × aantal`) works correctly for both modes because `prijs` is always per-unit (per stuk or per kg).

### Design system (Apple-style, light by default)
- **Tokens** live in `src/index.css` (`:root` + `.dark`): `--bg`, `--surface`, `--fill/-2/-3`, `--label/-2/-3/-4`, `--separator`, `--accent` (#007AFF), `--green`, `--red`, `--orange` and their `-tint`s. Use them as `bg-[var(--surface)]`, `text-[var(--label-2)]` etc. — dark mode then works automatically, no `dark:` variants needed. The old `--pos-*` names are aliases only; don't use them in new code.
- **Font**: Geist Variable (self-hosted via `@fontsource-variable`, works offline); receipts use Geist Mono (`font-receipt`). Money is always `tabular-nums`.
- **Type scale**: `.t-largetitle .t-title .t-title2 .t-headline .t-body .t-callout .t-subhead .t-footnote .t-caption .t-overline`.
- **Motion**: SwiftUI springs as CSS `linear()` curves (`--spring-smooth|snappy|bouncy` + `-duur`). Use `.press` for tappable things and `.anim-sheet/pop/rise/slide/toast` for entrances. Respect `prefers-reduced-motion` (handled globally).
- **Components**: `src/components/ui.tsx` — `Button`, `IconButton`, `Sheet`/`SheetHeader` (use `dismissable={false}` while a payment runs), `Segmented`, `Toggle`, `Section`/`Row` (inset grouped lists), `TextField`, `Badge`, `EmptyState`, `PageHeader`, `Avatar`, `Merk`, `fmtEuro`. Build new UI from these instead of ad-hoc styles.
- **Forms** close only when the store mutation returns `true` (all beheer mutations return `Promise<boolean>`); destructive actions always ask a second tap.
- Theme: `useInstellingenStore.thema` (`light` default, `dark`, `auto`), applied in `App.tsx → useThema()` and pre-paint in `index.html`. The customer display is always light.

### Bonprinter, keukenbon, bestelnummer
- **Printing never blocks a sale**: `slaagBetaling` books the transaction (outbox) first, then prints. All `src/lib/printer.ts` functions return `{ ok, fout }` and never throw.
- ESC/POS bytes are built in the renderer (`src/lib/escpos.ts`, codepage PC858 with €) and sent RAW to the Windows spooler by Electron (`electron/main.cjs` → `print-raw`: PowerShell + a small C# winspool helper compiled once to a DLL in userData; jobs are queued). Printer name, paper width (48/32 columns) and auto cash drawer are device-only settings in `useInstellingenStore` (`bonprinter`, `bonBreedte`, `kassaladeAuto`).
- **Keukenbon**: printed when at least one cart item's product has `keukenbon: true` (checked against the current product store; variation items have id `productId__variatie__extras`). The whole order is printed. A failed kitchen print pauses the receipt countdown and shows "Opnieuw".
- **Bestelnummer**: device-local counter 1–999 (`src/utils/bestelnummer.ts`), stored on the transaction with `bestelType` (`afhalen` | `hier`, chosen in the cart, resets after each order). Not shown on the customer display.
- **Gesplitst**: cash part + rest via pin; `contantCents`/`pinCents` on the transaction; reports count the parts as contant/pin.
- **Database schema**: `supabase/schema.sql` is the single, complete description of the live database (tables, RLS, realtime, storage). There is no migrations folder and no migration history: do NOT run `db push`. To change the schema, edit `schema.sql` and apply only the idempotent delta with `npx supabase db query --remote -f <file>` (after user approval). Backups made before destructive changes go in `supabase/backup/` (git-ignored).

### Print CSS
`src/index.css` has a global `@media print` rule that hides everything except `#bon-content` (receipt). It relies on `visibility: hidden` + `visibility: visible` rather than `display` to avoid reflow.

### localStorage keys
`pos-producten`, `pos-categorieen`, `pos-kortingen`, `pos-personeel`, `pos-instellingen`, `pos-cart`, `pos-transacties`, `pos-bewaarde-carts`, `pos-pending-sync` (outbox), `pos-app`, `pos-promo-cache` (promotions; image promos dropped from the cache above ~1.5 MB so storage never fills up at the outbox's expense — never use the old key `pos-promoties`, it is migrated and wiped on load). Promo videos are own uploads (`src/lib/promoVideo.ts`): private Storage bucket `promo-media` (path `<storeId>/<uuid>.<ext>`, max 50 MB, RLS via `user_owns_store`), stored in `video_url` as `opslag:<path>`; the display downloads each once into IndexedDB (`pos-video-cache`) and plays it as a `blob:` URL (works offline, no repeated 4G data). Old embed links still render as iframe. The customer display is a separate window that only renders `CustomerDisplayPage`: it loads promotions itself and rehydrates promo/korting/instellingen stores on `storage` events. All persisted stores use `version` + `migrate` to handle schema changes — bump `version` and add a migration case when changing persisted state shape.
