# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Mercaro POS: the till app of a foodtruck. React + Vite + TypeScript, Zustand, Tailwind; runs as an Electron app on a Windows touchscreen laptop (the **kassa**) and as a browser app on Vercel (**beheer**, for the owner's phone/laptop). Supabase is the backend. The UI language is Dutch; keep user-facing text Dutch.

## Commands

```bash
npm run dev            # Vite dev server at http://localhost:5173
npm run build          # tsc -b && vite build (type-check first, then bundle)
npm run preview        # serve the dist/ build locally
npx tsc -b             # type-check only (plain `tsc --noEmit` checks NOTHING: root tsconfig only has references)
npm run electron:dev   # Vite + Electron window
npm run electron:build # tsc + vite build (ELECTRON_BUILD=true → relative base) + electron-builder → release/Mercaro POS Setup 0.1.0.exe (NSIS, unsigned)
npx supabase functions deploy mollie --yes   # deploy the Mollie Edge Function
```

There is no test runner. Validate with `npx tsc -b` then `npm run build`.

Env (`.env`, git-ignored; baked into the build by `vite.config.ts → define`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (public by design, RLS protects the data), `VITE_MOLLIE_TEST_MODE` (`true` shows the simulation links in the payment modal — must be `false` for the production installer). Without the Supabase vars the app runs local-only.

Deploy: pushing `main` to GitHub auto-deploys the beheer build to Vercel (project "pos-kip"), so ask the user before pushing. The kassa only changes when a new installer is built and installed on the laptop. Commit/push only when asked; branch first (user's flow: feature branch → fast-forward merge into `main`).

## Reliability rules (this is a till: it must never fail)

- **Offline-first.** The device is the source of truth; Supabase is backup + reporting. Products, categories, cart, parked carts and recent transactions are persisted in localStorage so the till starts and sells without internet.
- **Every sale goes into the outbox first** (`pos-pending-sync`, `useTransactieStore`) and is removed only after header *and* lines are confirmed. Writes are idempotent (client-generated ids + `upsert ... ignoreDuplicates`), so retries never double-book. Sync runs on start, every 30 s and on `online`.
- **Printing never blocks a sale**: `slaagBetaling` books the transaction (outbox) first, then prints. All `src/lib/printer.ts` functions return `{ ok, fout }` and never throw.
- **Pin payments** go through the Supabase Edge Function `supabase/functions/mollie` (no local server). It only does: list terminals, start / poll / cancel a payment. Payments are created with an Idempotency-Key. "Annuleren" cancels on the terminal; if that is not confirmed the app keeps polling. A "handmatig afronden" fallback always exists. During a pin payment the modal cannot be closed (backdrop, Escape, swipe).
- Self-healing in Electron: a crashed or frozen renderer is reloaded automatically; cart and outbox live in localStorage and survive it.

## Security rules (real money; do not weaken)

- **Mollie key** lives only in the Supabase secret `MOLLIE_API_KEY` (never in the app, repo or `.env`). Enter it with `npx supabase secrets set`, not in the Terminal-ID field in Instellingen (that field only accepts `term_…`).
- **Who may pay**: the Edge Function requires a valid Supabase session whose **user id** (uuid, not e-mail: an e-mail can be claimed by a new sign-up) is in the comma-separated secret `POS_TOEGESTANE_GEBRUIKERS`. Empty/missing = nobody (fails closed); anonymous users are refused. It validates amount (integer cents, ≤ €9999), `term_…`/`tr_…` id formats and the idempotency key.
- **Sign-ups** are disabled in Supabase (Auth → Sign In / Providers) and there is no register function in the app. There is exactly one account.
- **RLS everywhere**: every table is protected by `user_owns_store(store_id)`; never add a table without RLS. The anon key is public.
- **CSP**: `vite.config.ts → cspMeta()` injects a strict Content-Security-Policy `<meta>` into the built `index.html` (works on `file://` where response headers don't). Inline scripts are allowed only via their sha256 hash (computed after normalising CRLF → LF, as the HTML parser does). Adding another inline `<script>` is fine (hash is recomputed); adding external hosts requires editing `connect-src`/`img-src`/`frame-src` there. The dev server has no CSP (HMR).
- **Electron hardening** (`electron/main.cjs`): `sandbox`, `contextIsolation`, no node integration, DevTools only in dev, `setWindowOpenHandler` (only `about:blank` for the PDF export + `*.mollie.com` via the system browser), navigation limited to files under `dist/`, all permission requests denied (except fullscreen), webviews blocked, and every IPC handler checks `event.senderFrame` (`vanEigenVenster`; kassa-only calls reject the customer display). New IPC handlers must do the same. `print-raw` passes the printer name via env vars, never in the command line.
- Never log or commit secrets. `supabase/backup/` holds business data and is git-ignored.

## Two modes (`src/lib/modus.ts`)
- **kassa** — Electron (or a browser opened once with `?kassa=1`; `?kassa=0` resets). Selling, payments, per-employee carts, outbox sync. Pages: Kassa, Geparkeerd, Transacties, Producten, Rapportages, Instellingen.
- **beheer** — any normal browser (Vercel). Only `BEHEER_PAGINAS`: Transacties, Rapportages, Productbeheer, Instellingen; no BetalingModal, no employee select, no refunds, no printing of kitchen tickets. Transactions are read from Supabase (`laadPeriode`, paginated in pages of 1000 — never rely on a single select, Supabase caps rows at 1000) and refreshed live via a realtime channel on `transactions`.

## Beheer-data rule (`src/lib/beheer.ts → schrijf()`)
Products, categories, discounts, employees, promotions and shared settings have **Supabase as the single source of truth**. Every mutation writes to Supabase FIRST and only updates the local cache on success; offline or failed writes are refused with a toast (`useMeldingStore` / `<Meldingen />`). Never add optimistic local writes for this data. Local caches are refreshed on start, on `online`, on `visibilitychange` and every 15 min (`App.tsx → laadBeheerData`). Device-only settings (theme, sound, customer display, terminal id, printer, paper width, drawer) stay local and are never synced.

## Single hidden store
There is no store/vestiging UI. All Supabase rows still carry a `store_id` (RLS: `user_owns_store`), so `App.tsx → bepaalVestiging()` silently picks the user's oldest active store (or creates "Foodtruck" on first login) and keeps it in `useAppStore.currentStoreId` + `pos-device-store`. There is no day-closing (dagafsluiting) feature and "kas tellen" (cash count) is deliberately not built yet (paused by the user); revenue overviews live on the Rapportages page.

## Database (Supabase)
`supabase/schema.sql` is the single, complete description of the live database (tables, `user_owns_store`, RLS, realtime publication, storage bucket `promo-media`). There is no migrations folder and no migration history on the remote: **never run `db push`**. To change the schema: edit `schema.sql`, then apply only the idempotent delta (`add column if not exists`, …) with `npx supabase db query --remote --yes -f <file>` after the user approves (read-only checks: `--read-only -o csv`; multi-line SQL must come from a file, not an argument). Take a JSON backup into `supabase/backup/` before anything destructive. Tables: `stores`, `store_settings`, `categories`, `products`, `discounts`, `employees`, `promotions`, `transactions`, `transaction_lines`.

## Architecture

### Stack
React 18 + Vite 6, TypeScript (strict), Zustand 5, TailwindCSS 3 (`darkMode: 'class'`), Lucide React icons, `qrcode.react` for QR codes on receipts, `vite-plugin-pwa`.

### Routing
No router library. `useAppStore.huidigePagina` (type `Page`) drives which page renders. `App.tsx → Layout` renders the active page conditionally inside `<main>`. Adding a page requires: a `Page` union member in `src/types/index.ts`, an entry in `menuItems` (`Sidebar.tsx`), a conditional render in `App.tsx`, and — if it must exist in beheer mode — an entry in `BEHEER_PAGINAS` (`src/lib/modus.ts`). The customer display is not a page: `main.tsx` renders only `CustomerDisplayPage` when the path is `/customer-display` or the hash is `#klantenscherm`.

### State — Zustand stores (`src/store/`)

| Store | Persisted | Purpose |
|---|---|---|
| `useAppStore` | `pos-app` (sidebar state, store id) | active page, sidebar collapse, `menuOpen` (mobile drawer, not persisted), `currentStoreId` |
| `useAuthStore` | ✗ (Supabase session) | login/logout, session |
| `useProductStore` | ✓ v4 (local copy) | product catalogue (variaties, extras, `keukenbon`), synced from Supabase |
| `useCategorieStore` | ✓ v4 (local copy) | categories (name, hex color, sort order) |
| `useKortingStore` | ✓ | discounts (3 types: stapel / gratis / percentage) |
| `useCartStore` | ✓ `pos-cart` v2 | one cart per employee (device-local). `items` = active employee's cart; others in `geparkeerd`. `bestelType` (afhalen/hier, not persisted, resets per order). Follows `usePersoneelStore.activeMedewerkerId` via a subscription at the bottom of the file |
| `useTransactieStore` | ✓ `pos-transacties` (35 days) | transactions, outbox sync, refund logic, `laadPeriode`, realtime (beheer) |
| `useBetalingStore` | ✗ session | payment modal open/closed |
| `usePersoneelStore` | ✓ v2 + migrate | employees (naam, initialen, kleur, rol) |
| `useInstellingenStore` | ✓ v1 | business info, logo (base64), receipt layout, theme, device-only printer/customer-display settings |
| `useBewaardWinkelwagenStore` | ✓ `pos-bewaarde-carts` | parked carts (device-local only) |
| `usePromoStore` | ✓ `pos-promo-cache` | customer-display promotions |
| `useMeldingStore` | ✗ | toasts (`toonMelding`) |

**Selector rule:** Zustand selectors must return stable references — never sort/transform inside a selector. Use `useMemo` for derived data. Creating a new array or object inside a selector causes an infinite render loop.

**Persisted state shape changes**: all persisted stores use `version` + `migrate`; bump `version` and add a migration case when changing the shape.

### Discount calculation (`src/utils/kortingBerekening.ts`)
- `berekenKortingen(items, kortingen)` → `{ regels, totaal }` — aggregate discount per rule (totals panel and checkout)
- `berekenItemKortingMap(items, kortingen)` → `Map<productId, amount>` — per-product discount (strikethrough prices in cart rows and on the customer display)

Both apply the same date/active guards and support all three discount types. Keep them in sync.

### Payment flow (`BetalingModal.tsx`)
`Cart` → `BetalingModal` (via `useBetalingStore.openModal`). Internal `scherm` state: `methode → contant | pin | cadeaubon | splits → splits-pin | bon`. Pin uses `useMollieTerminal` (`src/hooks`) → `src/lib/mollie.ts` (Edge Function client; `leesbareFout` maps errors to Dutch hints) and the terminal id from `src/utils/kassaInstellingen.ts` (validated `term_…`). `slaagBetaling(methode, {betaaldCents, contantCents, pinCents})` guards against double booking (`geboektRef`), assigns the order number, books the transaction (outbox), opens the drawer, prints the kitchen ticket and shows the `bon` screen (`BonView`, 10-second countdown that pauses on a kitchen-print error). The customer receipt goes to the thermal printer, falling back to `window.print()`.
- **Gesplitst**: cash part + rest via pin; `contantCents`/`pinCents` on the transaction; reports count the parts as contant/pin.

### kg vs. stuk products
`product.prijsType === 'kg'` signals weight-based pricing. In the cart, `CartItem.aantal` stores **kg as a decimal** (e.g. `0.5` for 500 g). The numpad buffers raw grams as a string and converts on every keypress: `updateAantal(id, parseInt(gramBuffer) / 1000)`. Display converts back: `Math.round(aantal * 1000) + ' g'`. `totaal()` (`prijs × aantal`) works for both because `prijs` is always per unit. Variation items have cart id `productId__variatie__extras`.

### Bonprinter, keukenbon, bestelnummer
- ESC/POS bytes are built in the renderer (`src/lib/escpos.ts`, codepage PC858 with €, logo raster, QR) and sent RAW to the Windows spooler by Electron (`electron/main.cjs` → `print-raw`: PowerShell `-EncodedCommand` + a small C# winspool helper compiled once to a DLL in userData; jobs are queued; CLIXML noise stripped). Printer name, paper width (48/32 columns) and auto cash drawer are device-only settings (`bonprinter`, `bonBreedte`, `kassaladeAuto`). Without Electron, printing falls back to `window.print()`.
- **Keukenbon**: printed when at least one cart item's product has `keukenbon: true` (checked against the current product store); the whole order is printed. Can be reprinted from the transaction sheet ("OPNIEUW GEPRINT").
- **Bestelnummer**: device-local counter 1–999 (`src/utils/bestelnummer.ts`), stored on the transaction with `bestelType` (`afhalen` | `hier`, chosen in the cart). **Never shown on the customer display.**

### Pages worth knowing
- **Transacties** (`TransactiesPage`, kassa + beheer): today's sales only, newest first, filter Alle/Pin/Contant, search by order number/product/employee, and **no day/revenue total** (that belongs in Rapportages). Shares `src/components/TransactieLijst.tsx` (`TransactieLijst`, `TransactieSheet`, `METHODE`, `naarBon`) with Rapportages.
- **Rapportages**: KPIs, revenue per hour/day (`OmzetDiagram`), `TopProducten`, `ProductenPerDag`, `DrukteKaart` heatmap, per-employee/category, CSV (sales + products) and PDF export (all interpolated values go through `escapeHtml`).
- **Instellingen**: business/receipt, employees, customer display + promotions, printer (`PrinterSectie`), terminal id, theme.
- **Productbeheer**: products (incl. keukenbon toggle per product and per category), categories, discounts.

### Customer display (`CustomerDisplayPage`)
A separate Electron window that only renders this page; it loads promotions itself and reads the cart from localStorage `pos-klantendisp-items` (storage event + 1 s poll), and rehydrates promo/korting/instellingen stores on `storage` events. Electron auto-opens it on a second screen and closes it when that screen goes away (`klantenscherm-auto` IPC, `volgSchermen()`). Always light theme.
- **Transition**: the promo layer never unmounts; with an order it shrinks (`transform` + `clip-path`, SwiftUI `--spring-smooth`) into a rounded card on the right while the order panel slides in from the left, and back when the cart empties (the panel keeps the last order until it is off-screen, `getoond`). Videos keep playing through the transition. Keep it `transform`/`clip-path`/`opacity` only.
- **Promotions** (`usePromoStore`, `PromoSlideshow`): image (base64), text, or video. Videos are own uploads (`src/lib/promoVideo.ts`): private Storage bucket `promo-media` (path `<storeId>/<uuid>.<ext>`, max 50 MB, RLS via `user_owns_store`), stored in `video_url` as `opslag:<path>`; the display downloads each once into IndexedDB (`pos-video-cache`) and plays it as a `blob:` URL (offline, no repeated mobile data). Old embed links still render as an iframe (YouTube/Vimeo only, per CSP).

### Design system (Apple-style, light by default)
- **Tokens** live in `src/index.css` (`:root` + `.dark`): `--bg`, `--surface`, `--fill/-2/-3`, `--label/-2/-3/-4`, `--separator`, `--accent` (#007AFF), `--green`, `--red`, `--orange` and their `-tint`s. Use them as `bg-[var(--surface)]`, `text-[var(--label-2)]` etc. — dark mode then works automatically, no `dark:` variants needed. The old `--pos-*` names are aliases only; don't use them in new code.
- **Font**: Geist Variable (self-hosted via `@fontsource-variable`, works offline); receipts use Geist Mono (`font-receipt`). Money is always `tabular-nums`.
- **Type scale**: `.t-largetitle .t-title .t-title2 .t-headline .t-body .t-callout .t-subhead .t-footnote .t-caption .t-overline`.
- **Motion**: SwiftUI springs as CSS `linear()` curves (`--spring-smooth|snappy|bouncy` + `-duur`). Use `.press` for tappable things and `.anim-sheet/pop/rise/slide/toast` for entrances. Respect `prefers-reduced-motion` (handled globally).
- **Components**: `src/components/ui.tsx` — `Button`, `IconButton`, `Sheet`/`SheetHeader` (use `dismissable={false}` while a payment runs), `Segmented`, `Toggle`, `Section`/`Row` (inset grouped lists), `TextField`, `Badge`, `EmptyState`, `PageHeader`, `Avatar`, `Merk`, `fmtEuro`. Build new UI from these instead of ad-hoc styles.
- **Sheets render through `createPortal` into `document.body`** (a `transform` on an ancestor would otherwise break `position: fixed`). Use `Sheet`, never a hand-rolled fixed overlay inside a page.
- **Forms** close only when the store mutation returns `true` (all beheer mutations return `Promise<boolean>`); destructive actions always ask a second tap.
- Theme: `useInstellingenStore.thema` (`light` default, `dark`, `auto`), applied in `App.tsx → useThema()` and pre-paint in `index.html`.

### Mobile (beheer on a phone, < 768 px: `useIsMobiel`)
Only the beheer pages are used on phones, so all mobile work targets those; the kassa layout is unchanged.
- The sidebar becomes a slide-in drawer (`useAppStore.menuOpen`, `.material`, springs, dimmed backdrop, swipe-left or tap outside closes; `navigeerNaar` closes it). `MobielBalk` is the iOS-style nav bar: menu button + small title that fades in with a blur material once the page has scrolled past the large title (`App.tsx` tracks the scroll of the page container).
- `Sheet` becomes a bottom sheet on phones: grabber, drag down on the grabber/header to dismiss (`useVeegSluiten`; content still scrolls; not dismissable while a payment runs), safe-area padding. The sheet surface is the *inner* dragged layer; the outer element holds the entrance animation (an animation with `fill-mode: both` would otherwise override the drag transform).
- Page padding is `px-4 sm:px-6 lg:px-10`, bottom padding includes `env(safe-area-inset-bottom)`; inputs are ≥ 16 px on phones (index.css) so iOS doesn't zoom; avoid horizontal overflow (check horizontal scrollers use `-mx-4 px-4 sm:-mx-6 sm:px-6`).
- Pointer-event swipes only react to touch/pen (never the mouse).

### Print CSS
`src/index.css` has a global `@media print` rule that hides everything except `#bon-content` (receipt). It relies on `visibility: hidden` + `visibility: visible` rather than `display` to avoid reflow.

### localStorage / IndexedDB keys
`pos-producten`, `pos-categorieen`, `pos-kortingen`, `pos-personeel`, `pos-instellingen`, `pos-cart`, `pos-transacties`, `pos-bewaarde-carts`, `pos-pending-sync` (outbox), `pos-app`, `pos-device-store`, `pos-modus`, `pos-bestelnummer`, `pos-klantendisp-items`, `pos-promo-cache` (promotions; image promos are dropped from the cache above ~1.5 MB so storage never fills up at the outbox's expense — never use the old key `pos-promoties`, it is migrated and wiped on load); IndexedDB `pos-video-cache`.

## Testing UI changes without a login
There is no test runner, but layouts can be checked visually: start a second dev server without Supabase (`VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= npx vite --port 5180`, app then runs local-only in beheer mode), seed localStorage (`pos-categorieen`, `pos-producten`, `pos-transacties`, `pos-modus = kassa` for till mode) and capture screenshots with a hidden Electron `BrowserWindow` (`show: true, opacity: 0` so it still renders; `capturePage()`). Stop only the servers you started.
