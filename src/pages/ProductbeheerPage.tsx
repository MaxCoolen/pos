import { useMemo, useState, type ReactNode } from 'react'
import {
  Plus, Trash2, ChevronUp, ChevronDown, ChevronRight, Percent, Gift, Layers,
  Search, X, Package, Tag, Check, Scale, ChefHat,
} from 'lucide-react'
import { useProductStore } from '../store/useProductStore'
import { useCategorieStore } from '../store/useCategorieStore'
import { useKortingStore } from '../store/useKortingStore'
import { useInstellingenStore } from '../store/useInstellingenStore'
import {
  Badge, Button, EmptyState, IconButton, PageHeader, Section, Segmented,
  Sheet, SheetHeader, TextField, Toggle, fmtEuro,
} from '../components/ui'
import type { Product, Categorie, Korting, KortingType, BtwPercentage, ProductVariatie, ProductExtra } from '../types'

// ─── helpers ──────────────────────────────────────────────────────────────────

type TabId = 'producten' | 'categorieen' | 'kortingen'

/** "4,50" en "4.50" → 4.5; leeg of onzin → NaN */
function leesBedrag(s: string) {
  const n = parseFloat(s.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : NaN
}
const toonBedrag = (n: number) => (n ? String(n).replace('.', ',') : '')

const CATEGORIE_KLEUREN = [
  '#FF3B30', '#FF9500', '#FFCC00', '#34C759', '#00C7BE', '#30B0C7',
  '#007AFF', '#5856D6', '#AF52DE', '#FF2D55', '#A2845E', '#8E8E93',
]

function Label({ children, extra }: { children: ReactNode; extra?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between mb-2">
      <p className="t-overline">{children}</p>
      {extra}
    </div>
  )
}

function BedragVeld({ waarde, onChange, placeholder = '0,00', autoFocus }: { waarde: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean }) {
  return (
    <div className="relative">
      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 t-callout text-[var(--label-3)] pointer-events-none">€</span>
      <TextField
        inputMode="decimal"
        autoFocus={autoFocus}
        className="w-full pl-8 tabular-nums"
        placeholder={placeholder}
        value={waarde}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.,]/g, ''))}
      />
    </div>
  )
}

/** Verwijderen met bevestiging, onderaan een sheet */
function VerwijderRegel({ label, onBevestig }: { label: string; onBevestig: () => Promise<unknown> | void }) {
  const [zeker, setZeker] = useState(false)
  return zeker ? (
    <div className="anim-rise grid grid-cols-2 gap-2">
      <Button size="lg" onClick={() => setZeker(false)}>Annuleren</Button>
      <Button size="lg" variant="destructive" onClick={() => void onBevestig()}>Definitief verwijderen</Button>
    </div>
  ) : (
    <Button size="lg" full variant="destructive-tinted" onClick={() => setZeker(true)}>
      <Trash2 size={17} /> {label}
    </Button>
  )
}

/** Lijst van naam + bedrag regels (variaties / extra's) */
function RegelEditor<T extends { id: string; naam: string }>({
  titel, uitleg, leeg, regels, bedragVan, onWijzig, onNieuw,
}: {
  titel: string
  uitleg: string
  leeg: string
  regels: T[]
  bedragVan: (r: T) => number
  onWijzig: (regels: T[], id?: string, veld?: 'naam' | 'bedrag', waarde?: string) => void
  onNieuw: () => void
}) {
  // Bedragen als tekst bijhouden zodat "4," tijdens typen niet verdwijnt
  const [tekst, setTekst] = useState<Record<string, string>>({})
  return (
    <div>
      <Label extra={<button type="button" onClick={onNieuw} className="t-subhead font-semibold text-[var(--accent-text)] inline-flex items-center gap-1"><Plus size={15} /> Toevoegen</button>}>
        {titel}
      </Label>
      {regels.length === 0 ? (
        <p className="t-footnote text-[var(--label-3)] rounded-[12px] bg-[var(--fill-3)] px-3.5 py-3">{leeg}</p>
      ) : (
        <div className="space-y-2">
          {regels.map((r) => (
            <div key={r.id} className="anim-rise grid grid-cols-[1fr_112px_36px] gap-2 items-center">
              <TextField
                className="min-w-0"
                placeholder="Naam"
                value={r.naam}
                onChange={(e) => onWijzig(regels, r.id, 'naam', e.target.value)}
              />
              <BedragVeld
                waarde={tekst[r.id] ?? toonBedrag(bedragVan(r))}
                onChange={(v) => { setTekst((t) => ({ ...t, [r.id]: v })); onWijzig(regels, r.id, 'bedrag', v) }}
              />
              <IconButton label="Verwijderen" onClick={() => onWijzig(regels.filter((x) => x.id !== r.id))} className="!bg-transparent hover:!bg-[var(--red-tint)] hover:!text-[var(--red)]">
                <X size={17} />
              </IconButton>
            </div>
          ))}
        </div>
      )}
      <p className="t-footnote text-[var(--label-3)] mt-2">{uitleg}</p>
    </div>
  )
}

// ─── PRODUCTEN ────────────────────────────────────────────────────────────────

type ProductForm = {
  naam: string
  prijs: string
  categorie: string
  prijsType: 'stuk' | 'kg'
  btw: BtwPercentage
  variaties: ProductVariatie[]
  extras: ProductExtra[]
  keukenbon: boolean
}

function ProductSheet({ bestaand, startCategorie, onSluit }: { bestaand: Product | null; startCategorie: string; onSluit: () => void }) {
  const { voegProductToe, updateProduct, verwijderProduct } = useProductStore()
  const btwStandaard = useInstellingenStore((s) => s.btwStandaard)
  const ruweCategorieen = useCategorieStore((s) => s.categorieen)
  const categorieen = useMemo(() => [...ruweCategorieen].sort((a, b) => a.volgorde - b.volgorde), [ruweCategorieen])

  const [form, setForm] = useState<ProductForm>(() => bestaand
    ? { naam: bestaand.naam, prijs: toonBedrag(bestaand.prijs), categorie: bestaand.categorie, prijsType: bestaand.prijsType, btw: bestaand.btw, variaties: bestaand.variaties ?? [], extras: bestaand.extras ?? [], keukenbon: Boolean(bestaand.keukenbon) }
    : {
        naam: '', prijs: '', categorie: startCategorie, prijsType: 'stuk', btw: btwStandaard, variaties: [], extras: [],
        // Nieuw product neemt de keukenbon over van de rest van de categorie
        keukenbon: useProductStore.getState().producten.some((p) => p.categorie === startCategorie && p.keukenbon),
      })
  const [bezig, setBezig] = useState(false)

  const prijs = leesBedrag(form.prijs)
  const heeftVariaties = form.variaties.length > 0
  const fout =
    !form.naam.trim() ? 'Vul een naam in'
    : !heeftVariaties && !(prijs >= 0) ? 'Vul een geldige prijs in'
    : !form.categorie ? 'Kies een categorie'
    : form.variaties.some((v) => !v.naam.trim()) ? 'Elke variatie heeft een naam nodig'
    : form.variaties.some((v) => !(v.prijs > 0)) ? 'Elke variatie heeft een prijs nodig'
    : form.extras.some((e) => !e.naam.trim()) ? "Elke extra heeft een naam nodig"
    : null

  async function opslaan() {
    if (fout || bezig) return
    setBezig(true)
    const data: Omit<Product, 'id'> = {
      naam: form.naam.trim(),
      // Met variaties is de basisprijs de goedkoopste variatie (zo staat hij op de tegel)
      prijs: heeftVariaties ? Math.min(...form.variaties.map((v) => v.prijs)) : prijs,
      categorie: form.categorie,
      prijsType: form.prijsType,
      btw: form.btw,
      variaties: form.variaties.map((v) => ({ ...v, naam: v.naam.trim() })),
      extras: form.extras.map((e) => ({ ...e, naam: e.naam.trim() })),
      keukenbon: form.keukenbon,
    }
    const ok = bestaand ? await updateProduct(bestaand.id, data) : await voegProductToe(data)
    setBezig(false)
    if (ok) onSluit()
  }

  return (
    <Sheet onClose={onSluit} width={560} label="Product">
      <SheetHeader title={bestaand ? 'Product bewerken' : 'Nieuw product'} onClose={onSluit} />
      <form className="px-6 pb-6 space-y-6 overflow-y-auto scroll-thin" onSubmit={(e) => { e.preventDefault(); void opslaan() }}>
        <div className="grid grid-cols-[1fr_150px] gap-3">
          <div>
            <Label>Naam</Label>
            <TextField autoFocus={!bestaand} className="w-full" placeholder="Bijv. Kipburger" value={form.naam} onChange={(e) => setForm({ ...form, naam: e.target.value })} />
          </div>
          <div>
            <Label>{form.prijsType === 'kg' ? 'Prijs per kg' : 'Prijs'}</Label>
            {heeftVariaties ? (
              <div className="h-11 px-3.5 rounded-[12px] bg-[var(--fill-3)] grid items-center t-footnote text-[var(--label-3)]">Per variatie</div>
            ) : (
              <BedragVeld waarde={form.prijs} onChange={(prijs) => setForm({ ...form, prijs })} />
            )}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <Label>Verkoop per</Label>
            <Segmented
              value={form.prijsType}
              onChange={(prijsType) => setForm({ ...form, prijsType })}
              options={[{ value: 'stuk', label: 'Stuk' }, { value: 'kg', label: 'Kilogram' }]}
            />
          </div>
          <div>
            <Label>Btw</Label>
            <Segmented
              value={String(form.btw)}
              onChange={(v) => setForm({ ...form, btw: Number(v) as BtwPercentage })}
              options={[{ value: '0', label: '0%' }, { value: '9', label: '9%' }, { value: '21', label: '21%' }]}
            />
          </div>
        </div>

        <div
          className="flex items-center gap-3 rounded-[14px] px-4 py-3"
          style={{ background: form.keukenbon ? 'var(--orange-tint)' : 'var(--fill-3)' }}
        >
          <span className="w-9 h-9 rounded-[10px] grid place-items-center text-white shrink-0" style={{ background: form.keukenbon ? 'var(--orange)' : 'var(--label-4)' }}>
            <ChefHat size={18} />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block t-headline text-[var(--label)]">Keukenbon printen</span>
            <span className="block t-footnote text-[var(--label-3)]">
              Zit dit product in een bestelling, dan gaat de hele bestelling op een keukenbon.
            </span>
          </span>
          <Toggle on={form.keukenbon} onChange={(keukenbon) => setForm({ ...form, keukenbon })} label="Keukenbon printen" />
        </div>

        <div>
          <Label>Categorie</Label>
          {categorieen.length === 0 ? (
            <p className="t-footnote text-[var(--orange)]">Maak eerst een categorie aan (tab Categorieën).</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {categorieen.map((c) => {
                const actief = form.categorie === c.naam
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setForm({ ...form, categorie: c.naam })}
                    className={`press h-9 pl-2.5 pr-3.5 rounded-full inline-flex items-center gap-2 t-subhead font-medium ${actief ? 'bg-[var(--label)] text-[var(--surface)]' : 'bg-[var(--fill-2)] text-[var(--label)]'}`}
                  >
                    <span className="w-3 h-3 rounded-full" style={{ background: c.kleur, boxShadow: '0 0 0 1.5px rgba(255,255,255,0.6)' }} />
                    {c.naam}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <RegelEditor
          titel="Variaties"
          uitleg="Bijv. Klein / Groot. De kassa vraagt dan welke variatie; de prijs is de volledige verkoopprijs."
          leeg="Geen variaties"
          regels={form.variaties}
          bedragVan={(v) => v.prijs}
          onNieuw={() => setForm((f) => ({ ...f, variaties: [...f.variaties, { id: crypto.randomUUID(), naam: '', prijs: 0 }] }))}
          onWijzig={(regels, id, veld, waarde) => setForm((f) => ({
            ...f,
            variaties: id
              ? regels.map((x) => x.id !== id ? x : veld === 'naam' ? { ...x, naam: waarde! } : { ...x, prijs: leesBedrag(waarde!) || 0 })
              : regels,
          }))}
        />

        <RegelEditor
          titel="Extra's"
          uitleg="Bijv. Extra saus of kaas. Bedrag = meerprijs (0 = gratis)."
          leeg="Geen extra's"
          regels={form.extras}
          bedragVan={(e) => e.meerprijs}
          onNieuw={() => setForm((f) => ({ ...f, extras: [...f.extras, { id: crypto.randomUUID(), naam: '', meerprijs: 0 }] }))}
          onWijzig={(regels, id, veld, waarde) => setForm((f) => ({
            ...f,
            extras: id
              ? regels.map((x) => x.id !== id ? x : veld === 'naam' ? { ...x, naam: waarde! } : { ...x, meerprijs: leesBedrag(waarde!) || 0 })
              : regels,
          }))}
        />

        <div className="space-y-3 pt-1">
          <Button type="submit" variant="primary" size="lg" full disabled={!!fout || bezig}>
            {bezig ? 'Opslaan…' : fout ?? 'Opslaan'}
          </Button>
          {bestaand && (
            <VerwijderRegel
              label="Product verwijderen"
              onBevestig={async () => { if (await verwijderProduct(bestaand.id)) onSluit() }}
            />
          )}
        </div>
      </form>
    </Sheet>
  )
}

/** Keukenbon voor alle producten van een categorie in één keer aan of uit */
function KeukenbonCategorieRij({ items }: { items: Product[] }) {
  const zetKeukenbon = useProductStore((s) => s.zetKeukenbon)
  const [bezig, setBezig] = useState(false)
  const aan = items.filter((p) => p.keukenbon).length
  async function zet(waarde: boolean) {
    setBezig(true)
    await zetKeukenbon(items.map((p) => p.id), waarde)
    setBezig(false)
  }
  return (
    <div className="flex items-center gap-3 px-4 min-h-12 py-2">
      <ChefHat size={17} className="text-[var(--label-3)] shrink-0" />
      <span className="flex-1 t-subhead text-[var(--label-2)]">
        Keukenbon: <span className="tabular-nums">{aan} van {items.length}</span>
      </span>
      <Button size="sm" variant="gray" disabled={bezig || aan === items.length} onClick={() => void zet(true)}>Alles aan</Button>
      <Button size="sm" variant="gray" disabled={bezig || aan === 0} onClick={() => void zet(false)}>Alles uit</Button>
    </div>
  )
}

function ProductenTab({ zoek }: { zoek: string }) {
  const producten = useProductStore((s) => s.producten)
  const ruweCategorieen = useCategorieStore((s) => s.categorieen)
  const categorieen = useMemo(() => [...ruweCategorieen].sort((a, b) => a.volgorde - b.volgorde), [ruweCategorieen])
  const [sheet, setSheet] = useState<{ p: Product | null; cat: string } | null>(null)

  // Groeperen per categorie in kassavolgorde; producten zonder bekende categorie onderaan
  const groepen = useMemo(() => {
    const q = zoek.trim().toLowerCase()
    const gefilterd = q ? producten.filter((p) => p.naam.toLowerCase().includes(q) || p.categorie.toLowerCase().includes(q)) : producten
    const lijst: { cat: Categorie | null; naam: string; items: Product[] }[] = categorieen.map((c) => ({
      cat: c, naam: c.naam, items: gefilterd.filter((p) => p.categorie === c.naam).sort((a, b) => a.naam.localeCompare(b.naam, 'nl')),
    }))
    const bekend = new Set(categorieen.map((c) => c.naam))
    const zonder = gefilterd.filter((p) => !bekend.has(p.categorie))
    if (zonder.length) lijst.push({ cat: null, naam: 'Zonder categorie', items: zonder })
    return lijst.filter((g) => g.items.length > 0 || (!q && g.cat))
  }, [producten, categorieen, zoek])

  if (producten.length === 0) {
    return (
      <div className="card">
        <EmptyState
          icon={<Package size={30} />}
          title="Nog geen producten"
          text={categorieen.length === 0 ? 'Begin met een categorie (bijv. Burgers), en voeg daarna producten toe.' : 'Voeg je eerste product toe.'}
          action={<Button variant="primary" onClick={() => setSheet({ p: null, cat: categorieen[0]?.naam ?? '' })}><Plus size={17} /> Product toevoegen</Button>}
        />
        {sheet && <ProductSheet bestaand={sheet.p} startCategorie={sheet.cat} onSluit={() => setSheet(null)} />}
      </div>
    )
  }

  return (
    <div className="space-y-7">
      {groepen.length === 0 && (
        <div className="card"><EmptyState icon={<Search size={28} />} title="Niets gevonden" text={`Geen producten voor “${zoek}”.`} /></div>
      )}
      {groepen.map((g) => (
        <Section
          key={g.naam}
          title={
            <span className="inline-flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: g.cat?.kleur ?? 'var(--label-4)' }} />
              {g.naam} <span className="text-[var(--label-4)] normal-case tracking-normal">· {g.items.length}</span>
            </span>
          }
        >
          {g.items.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSheet({ p, cat: p.categorie })}
              className="w-full flex items-center gap-3 px-4 min-h-[58px] py-2 text-left hover:bg-[var(--fill-3)] active:bg-[var(--fill-2)] transition-colors"
            >
              <span className="flex-1 min-w-0">
                <span className="block t-headline text-[var(--label)] truncate">{p.naam}</span>
                {(p.variaties?.length || p.extras?.length || p.prijsType === 'kg' || p.keukenbon) ? (
                  <span className="flex flex-wrap gap-1.5 mt-1">
                    {p.keukenbon && <Badge tone="orange"><ChefHat size={11} /> Keuken</Badge>}
                    {p.prijsType === 'kg' && <Badge tone="orange"><Scale size={11} /> per kg</Badge>}
                    {!!p.variaties?.length && <Badge tone="accent">{p.variaties.length} variaties</Badge>}
                    {!!p.extras?.length && <Badge>{p.extras.length} extra's</Badge>}
                  </span>
                ) : null}
              </span>
              <span className="hidden sm:inline t-footnote text-[var(--label-3)] tabular-nums w-10 text-right">{p.btw}%</span>
              <span className="t-headline tabular-nums text-[var(--label)] w-24 text-right">
                {p.variaties?.length ? <span className="t-footnote text-[var(--label-3)] font-normal mr-1">vanaf</span> : null}
                {fmtEuro(p.prijs)}
              </span>
              <ChevronRight size={18} className="text-[var(--label-4)] shrink-0" />
            </button>
          ))}
          {g.cat && (
            <button type="button" onClick={() => setSheet({ p: null, cat: g.naam })} className="w-full flex items-center gap-2 px-4 h-12 t-subhead font-medium text-[var(--accent-text)] hover:bg-[var(--fill-3)] transition-colors">
              <Plus size={17} /> Product in {g.naam}
            </button>
          )}
          {g.items.length > 1 && <KeukenbonCategorieRij items={g.items} />}
        </Section>
      ))}
      {sheet && <ProductSheet bestaand={sheet.p} startCategorie={sheet.cat} onSluit={() => setSheet(null)} />}
    </div>
  )
}

// ─── CATEGORIEËN ──────────────────────────────────────────────────────────────

function CategorieSheet({ bestaand, onSluit }: { bestaand: Categorie | null; onSluit: () => void }) {
  const { categorieen, voegCategorieToe, updateCategorie, verwijderCategorie } = useCategorieStore()
  const aantalProducten = useProductStore((s) => (bestaand ? s.producten.filter((p) => p.categorie === bestaand.naam).length : 0))
  const [naam, setNaam] = useState(bestaand?.naam ?? '')
  const [kleur, setKleur] = useState(bestaand?.kleur ?? CATEGORIE_KLEUREN[categorieen.length % CATEGORIE_KLEUREN.length]!)
  const [bezig, setBezig] = useState(false)
  const dubbel = categorieen.some((c) => c.id !== bestaand?.id && c.naam.toLowerCase() === naam.trim().toLowerCase())

  async function opslaan() {
    if (!naam.trim() || dubbel || bezig) return
    setBezig(true)
    const ok = bestaand
      ? await updateCategorie(bestaand.id, { naam: naam.trim(), kleur })
      : await voegCategorieToe({ naam: naam.trim(), kleur })
    setBezig(false)
    if (ok) onSluit()
  }

  return (
    <Sheet onClose={onSluit} width={460} label="Categorie">
      <SheetHeader title={bestaand ? 'Categorie bewerken' : 'Nieuwe categorie'} onClose={onSluit} />
      <form className="px-6 pb-6 space-y-6 overflow-y-auto" onSubmit={(e) => { e.preventDefault(); void opslaan() }}>
        {/* Voorbeeldtegel zoals op de kassa */}
        <div className="flex justify-center">
          <div
            className="w-[168px] h-[104px] rounded-[18px] p-3.5 flex flex-col justify-between relative overflow-hidden"
            style={{ background: `linear-gradient(160deg, color-mix(in srgb, ${kleur} 16%, var(--surface)), color-mix(in srgb, ${kleur} 7%, var(--surface)))`, boxShadow: 'var(--shadow-card)' }}
          >
            <span className="absolute left-0 top-0 bottom-0 w-[5px]" style={{ background: kleur }} />
            <span className="t-headline text-[var(--label)] truncate">{naam || 'Categorie'}</span>
            <span className="t-subhead tabular-nums text-[var(--label-2)]">€ 6,50</span>
          </div>
        </div>
        <div>
          <Label>Naam</Label>
          <TextField autoFocus className="w-full" placeholder="Bijv. Burgers" value={naam} onChange={(e) => setNaam(e.target.value)} />
          {dubbel && <p className="t-footnote text-[var(--red)] mt-1.5">Deze naam bestaat al.</p>}
          {bestaand && aantalProducten > 0 && naam.trim() && naam.trim() !== bestaand.naam && (
            <p className="t-footnote text-[var(--label-3)] mt-1.5">De {aantalProducten} producten verhuizen mee naar de nieuwe naam.</p>
          )}
        </div>
        <div>
          <Label>Kleur</Label>
          <div className="flex flex-wrap gap-2.5 items-center">
            {CATEGORIE_KLEUREN.map((k) => (
              <button
                key={k}
                type="button"
                aria-label={k}
                onClick={() => setKleur(k)}
                className="press w-9 h-9 rounded-full grid place-items-center"
                style={{ background: k, boxShadow: kleur.toLowerCase() === k.toLowerCase() ? `0 0 0 3px var(--surface), 0 0 0 5px ${k}` : 'none' }}
              >
                {kleur.toLowerCase() === k.toLowerCase() && <Check size={16} strokeWidth={3} className="text-white" />}
              </button>
            ))}
            <label className="press w-9 h-9 rounded-full grid place-items-center cursor-pointer bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]" title="Eigen kleur">
              <input type="color" value={kleur} onChange={(e) => setKleur(e.target.value)} className="sr-only" />
            </label>
          </div>
        </div>
        <div className="space-y-3">
          <Button type="submit" variant="primary" size="lg" full disabled={!naam.trim() || dubbel || bezig}>
            {bezig ? 'Opslaan…' : 'Opslaan'}
          </Button>
          {bestaand && (
            aantalProducten > 0 ? (
              <p className="t-footnote text-[var(--label-3)] text-center">
                Verwijderen kan pas als er geen producten meer in staan ({aantalProducten}).
              </p>
            ) : (
              <VerwijderRegel label="Categorie verwijderen" onBevestig={async () => { if (await verwijderCategorie(bestaand.id)) onSluit() }} />
            )
          )}
        </div>
      </form>
    </Sheet>
  )
}

function CategorieenTab() {
  const { categorieen, verplaatsOmhoog, verplaatsOmlaag } = useCategorieStore()
  const producten = useProductStore((s) => s.producten)
  const sorted = useMemo(() => [...categorieen].sort((a, b) => a.volgorde - b.volgorde), [categorieen])
  const [sheet, setSheet] = useState<{ c: Categorie | null } | null>(null)

  return (
    <>
      <Section title="Volgorde op de kassa" footer="Gebruik de pijltjes om de volgorde van de categoriebalk op de kassa te wijzigen.">
        {sorted.length === 0 ? (
          <EmptyState icon={<Layers size={28} />} title="Nog geen categorieën" text="Categorieën groeperen je producten op de kassa, bijv. Burgers, Friet en Dranken." />
        ) : sorted.map((c, idx) => {
          const aantal = producten.filter((p) => p.categorie === c.naam).length
          return (
            <div key={c.id} className="flex items-center gap-2 pl-4 pr-2 min-h-[60px]">
              <button type="button" onClick={() => setSheet({ c })} className="flex-1 min-w-0 flex items-center gap-3 py-2 text-left">
                <span className="w-9 h-9 rounded-[10px] shrink-0" style={{ background: c.kleur }} />
                <span className="flex-1 min-w-0">
                  <span className="block t-headline text-[var(--label)] truncate">{c.naam}</span>
                  <span className="block t-footnote text-[var(--label-3)]">{aantal} product{aantal === 1 ? '' : 'en'}</span>
                </span>
              </button>
              <div className="flex items-center gap-1">
                <IconButton label="Omhoog" disabled={idx === 0} onClick={() => void verplaatsOmhoog(c.id)} className="disabled:opacity-25">
                  <ChevronUp size={18} />
                </IconButton>
                <IconButton label="Omlaag" disabled={idx === sorted.length - 1} onClick={() => void verplaatsOmlaag(c.id)} className="disabled:opacity-25">
                  <ChevronDown size={18} />
                </IconButton>
              </div>
              <ChevronRight size={18} className="text-[var(--label-4)] mx-1" />
            </div>
          )
        })}
      </Section>
      {sheet && <CategorieSheet bestaand={sheet.c} onSluit={() => setSheet(null)} />}
    </>
  )
}

// ─── KORTINGEN ────────────────────────────────────────────────────────────────

const KORTING_META: Record<KortingType, { label: string; uitleg: string; icon: typeof Percent; kleur: string }> = {
  percentage: { label: 'Procent',  uitleg: 'Bijv. 10% korting',            icon: Percent, kleur: '#007AFF' },
  stapel:     { label: 'Bundel',   uitleg: 'Bijv. 3 voor € 10',            icon: Layers,  kleur: '#FF9500' },
  gratis:     { label: 'Gratis',   uitleg: 'Bijv. koop 2, krijg 1 gratis', icon: Gift,    kleur: '#34C759' },
}

type KortingForm = {
  naam: string
  type: KortingType
  aantalVoor: string
  prijsVoor: string
  koopAantal: string
  gratisAantal: string
  percentage: string
  productIds: string[]
  vanDatum: string
  totDatum: string
  actief: boolean
}

function omschrijving(k: Pick<Korting, 'type' | 'aantalVoor' | 'prijsVoor' | 'koopAantal' | 'gratisAantal' | 'percentage'>) {
  if (k.type === 'stapel') return `${k.aantalVoor ?? '?'} voor ${k.prijsVoor != null ? fmtEuro(k.prijsVoor) : '?'}`
  if (k.type === 'gratis') return `Koop ${k.koopAantal ?? '?'}, krijg ${k.gratisAantal ?? '?'} gratis`
  return `${k.percentage ?? '?'}% korting`
}

function periode(k: Korting) {
  if (!k.vanDatum && !k.totDatum) return null
  const f = (d: string) => new Date(d).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })
  if (k.vanDatum && k.totDatum) return `${f(k.vanDatum)} – ${f(k.totDatum)}`
  return k.vanDatum ? `Vanaf ${f(k.vanDatum)}` : `Tot ${f(k.totDatum!)}`
}

function KortingSheet({ bestaand, onSluit }: { bestaand: Korting | null; onSluit: () => void }) {
  const { voegKortingToe, updateKorting, verwijderKorting } = useKortingStore()
  const producten = useProductStore((s) => s.producten)
  const [zoek, setZoek] = useState('')
  const [bezig, setBezig] = useState(false)
  const [form, setForm] = useState<KortingForm>(() => bestaand ? {
    naam: bestaand.naam, type: bestaand.type,
    aantalVoor: bestaand.aantalVoor != null ? String(bestaand.aantalVoor) : '',
    prijsVoor: bestaand.prijsVoor != null ? toonBedrag(bestaand.prijsVoor) : '',
    koopAantal: bestaand.koopAantal != null ? String(bestaand.koopAantal) : '',
    gratisAantal: bestaand.gratisAantal != null ? String(bestaand.gratisAantal) : '',
    percentage: bestaand.percentage != null ? String(bestaand.percentage) : '',
    productIds: bestaand.productIds, vanDatum: bestaand.vanDatum ?? '', totDatum: bestaand.totDatum ?? '', actief: bestaand.actief,
  } : {
    naam: '', type: 'percentage', aantalVoor: '', prijsVoor: '', koopAantal: '', gratisAantal: '', percentage: '',
    productIds: [], vanDatum: '', totDatum: '', actief: true,
  })

  const geheel = (s: string) => { const n = parseInt(s, 10); return Number.isFinite(n) && n > 0 ? n : undefined }
  const obj: Omit<Korting, 'id'> = {
    naam: form.naam.trim(),
    type: form.type,
    aantalVoor:   form.type === 'stapel' ? geheel(form.aantalVoor) : undefined,
    prijsVoor:    form.type === 'stapel' ? (leesBedrag(form.prijsVoor) >= 0 ? leesBedrag(form.prijsVoor) : undefined) : undefined,
    koopAantal:   form.type === 'gratis' ? geheel(form.koopAantal) : undefined,
    gratisAantal: form.type === 'gratis' ? geheel(form.gratisAantal) : undefined,
    percentage:   form.type === 'percentage' ? (() => { const n = leesBedrag(form.percentage); return n > 0 && n <= 100 ? n : undefined })() : undefined,
    productIds: form.productIds,
    vanDatum: form.vanDatum || null,
    totDatum: form.totDatum || null,
    actief: form.actief,
  }
  const fout =
    !obj.naam ? 'Vul een naam in'
    : form.type === 'percentage' && obj.percentage == null ? 'Vul een percentage tussen 1 en 100 in'
    : form.type === 'stapel' && (obj.aantalVoor == null || obj.prijsVoor == null) ? 'Vul aantal en prijs in'
    : form.type === 'gratis' && (obj.koopAantal == null || obj.gratisAantal == null) ? 'Vul beide aantallen in'
    : form.vanDatum && form.totDatum && form.totDatum < form.vanDatum ? 'Einddatum ligt vóór de startdatum'
    : null

  async function opslaan() {
    if (fout || bezig) return
    setBezig(true)
    const ok = bestaand ? await updateKorting(bestaand.id, obj) : await voegKortingToe(obj)
    setBezig(false)
    if (ok) onSluit()
  }

  const zichtbaar = useMemo(() => {
    const q = zoek.trim().toLowerCase()
    return [...producten].filter((p) => !q || p.naam.toLowerCase().includes(q)).sort((a, b) => a.naam.localeCompare(b.naam, 'nl'))
  }, [producten, zoek])

  function wisselProduct(id: string) {
    setForm((f) => ({ ...f, productIds: f.productIds.includes(id) ? f.productIds.filter((x) => x !== id) : [...f.productIds, id] }))
  }

  const datumCls = 'w-full h-11 px-3.5 rounded-[12px] bg-[var(--fill-3)] text-[var(--label)] t-callout outline-none border border-transparent focus:border-[var(--accent)]'

  return (
    <Sheet onClose={onSluit} width={560} label="Korting">
      <SheetHeader title={bestaand ? 'Korting bewerken' : 'Nieuwe korting'} subtitle={fout ? undefined : omschrijving(obj)} onClose={onSluit} />
      <form className="px-6 pb-6 space-y-6 overflow-y-auto scroll-thin" onSubmit={(e) => { e.preventDefault(); void opslaan() }}>
        <div>
          <Label>Naam</Label>
          <TextField autoFocus={!bestaand} className="w-full" placeholder="Bijv. Weekendactie" value={form.naam} onChange={(e) => setForm({ ...form, naam: e.target.value })} />
        </div>

        <div>
          <Label>Soort</Label>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(KORTING_META) as KortingType[]).map((t) => {
              const m = KORTING_META[t]
              const actief = form.type === t
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setForm({ ...form, type: t })}
                  className="press flex flex-col items-start gap-2 p-3 rounded-[14px] text-left"
                  style={{ background: actief ? `color-mix(in srgb, ${m.kleur} 14%, transparent)` : 'var(--fill-3)', boxShadow: actief ? `inset 0 0 0 2px ${m.kleur}` : 'none' }}
                >
                  <span className="w-8 h-8 rounded-[9px] grid place-items-center text-white" style={{ background: m.kleur }}><m.icon size={17} /></span>
                  <span className="t-headline text-[var(--label)]">{m.label}</span>
                  <span className="t-caption text-[var(--label-3)] -mt-1">{m.uitleg}</span>
                </button>
              )
            })}
          </div>
        </div>

        {form.type === 'percentage' && (
          <div className="w-40">
            <Label>Percentage</Label>
            <div className="relative">
              <TextField inputMode="decimal" className="w-full pr-8 tabular-nums" placeholder="10" value={form.percentage} onChange={(e) => setForm({ ...form, percentage: e.target.value.replace(/[^0-9.,]/g, '') })} />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 t-callout text-[var(--label-3)]">%</span>
            </div>
          </div>
        )}
        {form.type === 'stapel' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Aantal</Label>
              <TextField inputMode="numeric" className="w-full tabular-nums" placeholder="3" value={form.aantalVoor} onChange={(e) => setForm({ ...form, aantalVoor: e.target.value.replace(/\D/g, '') })} />
            </div>
            <div>
              <Label>Voor samen</Label>
              <BedragVeld waarde={form.prijsVoor} onChange={(prijsVoor) => setForm({ ...form, prijsVoor })} placeholder="10,00" />
            </div>
          </div>
        )}
        {form.type === 'gratis' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Koop</Label>
              <TextField inputMode="numeric" className="w-full tabular-nums" placeholder="2" value={form.koopAantal} onChange={(e) => setForm({ ...form, koopAantal: e.target.value.replace(/\D/g, '') })} />
            </div>
            <div>
              <Label>Krijg gratis</Label>
              <TextField inputMode="numeric" className="w-full tabular-nums" placeholder="1" value={form.gratisAantal} onChange={(e) => setForm({ ...form, gratisAantal: e.target.value.replace(/\D/g, '') })} />
            </div>
          </div>
        )}

        <div>
          <Label extra={form.productIds.length > 0 && (
            <button type="button" onClick={() => setForm({ ...form, productIds: [] })} className="t-footnote font-semibold text-[var(--accent-text)]">Alles wissen</button>
          )}>
            Geldt voor {form.productIds.length === 0 ? 'alle producten' : `${form.productIds.length} product${form.productIds.length === 1 ? '' : 'en'}`}
          </Label>
          <div className="rounded-[14px] bg-[var(--fill-3)] overflow-hidden">
            <div className="relative border-b border-[var(--separator)]">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--label-3)]" />
              <input value={zoek} onChange={(e) => setZoek(e.target.value)} placeholder="Zoek product" className="w-full h-10 pl-10 pr-3 bg-transparent t-subhead text-[var(--label)] placeholder:text-[var(--label-4)] outline-none" />
            </div>
            <div className="max-h-52 overflow-y-auto scroll-thin divide-y divide-[var(--separator)]">
              {zichtbaar.map((p) => {
                const aan = form.productIds.includes(p.id)
                return (
                  <button key={p.id} type="button" onClick={() => wisselProduct(p.id)} className="w-full flex items-center gap-3 px-3.5 h-11 text-left hover:bg-[var(--fill-3)]">
                    <span className={`w-[22px] h-[22px] rounded-full grid place-items-center shrink-0 transition-colors ${aan ? 'bg-[var(--accent)] text-white' : ''}`} style={aan ? undefined : { boxShadow: 'inset 0 0 0 1.5px var(--label-4)' }}>
                      {aan && <Check size={14} strokeWidth={3} />}
                    </span>
                    <span className="flex-1 t-subhead text-[var(--label)] truncate">{p.naam}</span>
                    <span className="t-footnote text-[var(--label-3)] truncate max-w-[40%]">{p.categorie}</span>
                  </button>
                )
              })}
              {zichtbaar.length === 0 && <p className="px-3.5 py-3 t-footnote text-[var(--label-3)]">Geen producten gevonden</p>}
            </div>
          </div>
          <p className="t-footnote text-[var(--label-3)] mt-2">Niets aangevinkt = de korting geldt voor alles.</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Vanaf</Label>
            <input type="date" className={datumCls} value={form.vanDatum} onChange={(e) => setForm({ ...form, vanDatum: e.target.value })} />
          </div>
          <div>
            <Label>Tot en met</Label>
            <input type="date" className={datumCls} value={form.totDatum} onChange={(e) => setForm({ ...form, totDatum: e.target.value })} />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-[14px] bg-[var(--fill-3)] px-4 h-[54px]">
          <span className="t-callout text-[var(--label)]">Actief</span>
          <Toggle on={form.actief} onChange={(actief) => setForm({ ...form, actief })} label="Actief" />
        </div>

        <div className="space-y-3">
          <Button type="submit" variant="primary" size="lg" full disabled={!!fout || bezig}>
            {bezig ? 'Opslaan…' : fout ?? 'Opslaan'}
          </Button>
          {bestaand && <VerwijderRegel label="Korting verwijderen" onBevestig={async () => { if (await verwijderKorting(bestaand.id)) onSluit() }} />}
        </div>
      </form>
    </Sheet>
  )
}

function KortingenTab() {
  const { kortingen, toggleActief } = useKortingStore()
  const [sheet, setSheet] = useState<{ k: Korting | null } | null>(null)
  const vandaag = new Date().toISOString().slice(0, 10)

  return (
    <>
      <Section title="Kortingen" footer="Actieve kortingen worden automatisch toegepast op de kassa en staan op de bon.">
        {kortingen.length === 0 ? (
          <EmptyState icon={<Tag size={28} />} title="Nog geen kortingen" text="Bijv. 3 voor € 10, of koop 2 krijg 1 gratis." />
        ) : kortingen.map((k) => {
          const m = KORTING_META[k.type]
          const verlopen = !!k.totDatum && k.totDatum < vandaag
          const p = periode(k)
          return (
            <div key={k.id} className="flex items-center gap-3 px-4 min-h-[66px]">
              <button type="button" onClick={() => setSheet({ k })} className={`flex-1 min-w-0 flex items-center gap-3 py-2.5 text-left transition-opacity ${k.actief && !verlopen ? '' : 'opacity-50'}`}>
                <span className="w-9 h-9 rounded-[10px] grid place-items-center text-white shrink-0" style={{ background: m.kleur }}><m.icon size={18} /></span>
                <span className="flex-1 min-w-0">
                  <span className="block t-headline text-[var(--label)] truncate">{k.naam}</span>
                  <span className="block t-footnote text-[var(--label-3)] truncate">
                    {omschrijving(k)}
                    {k.productIds.length > 0 ? ` · ${k.productIds.length} product${k.productIds.length === 1 ? '' : 'en'}` : ' · alle producten'}
                    {p ? ` · ${p}` : ''}
                  </span>
                </span>
                {verlopen && <Badge tone="red">Verlopen</Badge>}
              </button>
              <Toggle on={k.actief} onChange={() => void toggleActief(k.id)} label="Actief" />
            </div>
          )
        })}
      </Section>
      {sheet && <KortingSheet bestaand={sheet.k} onSluit={() => setSheet(null)} />}
    </>
  )
}

// ─── PAGINA ───────────────────────────────────────────────────────────────────

export function ProductbeheerPage() {
  const [tab, setTab] = useState<TabId>('producten')
  const [zoek, setZoek] = useState('')
  const [nieuw, setNieuw] = useState<TabId | null>(null)
  const aantalProducten = useProductStore((s) => s.producten.length)
  const ruweCategorieen = useCategorieStore((s) => s.categorieen)
  const eersteCategorie = useMemo(() => [...ruweCategorieen].sort((a, b) => a.volgorde - b.volgorde)[0]?.naam ?? '', [ruweCategorieen])

  const nieuwLabel = tab === 'producten' ? 'Product' : tab === 'categorieen' ? 'Categorie' : 'Korting'

  return (
    <div className="flex-1 overflow-y-auto scroll-thin bg-[var(--bg)]">
      <div className="max-w-[880px] mx-auto px-4 sm:px-6 lg:px-10 pt-1 md:pt-8 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <PageHeader
          title="Producten"
          subtitle={`${aantalProducten} producten · ${ruweCategorieen.length} categorieën`}
          actions={<Button variant="primary" onClick={() => setNieuw(tab)}><Plus size={18} /> {nieuwLabel}</Button>}
        />

        <div className="flex flex-col sm:flex-row gap-3 mb-7">
          <div className="sm:w-[360px]">
            <Segmented
              value={tab}
              onChange={(t) => { setTab(t); setZoek('') }}
              options={[{ value: 'producten', label: 'Producten' }, { value: 'categorieen', label: 'Categorieën' }, { value: 'kortingen', label: 'Kortingen' }]}
            />
          </div>
          {tab === 'producten' && (
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--label-3)]" />
              <input
                value={zoek}
                onChange={(e) => setZoek(e.target.value)}
                placeholder="Zoeken"
                className="w-full h-9 pl-9 pr-9 rounded-[10px] bg-[var(--fill-2)] t-subhead text-[var(--label)] placeholder:text-[var(--label-3)] outline-none focus:ring-2 focus:ring-[var(--accent-tint-2)]"
              />
              {zoek && (
                <button type="button" aria-label="Wissen" onClick={() => setZoek('')} className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 grid place-items-center rounded-full bg-[var(--label-4)] text-[var(--surface)]">
                  <X size={13} strokeWidth={3} />
                </button>
              )}
            </div>
          )}
        </div>

        <div key={tab} className="anim-rise">
          {tab === 'producten' && <ProductenTab zoek={zoek} />}
          {tab === 'categorieen' && <CategorieenTab />}
          {tab === 'kortingen' && <KortingenTab />}
        </div>
      </div>

      {nieuw === 'producten' && <ProductSheet bestaand={null} startCategorie={eersteCategorie} onSluit={() => setNieuw(null)} />}
      {nieuw === 'categorieen' && <CategorieSheet bestaand={null} onSluit={() => setNieuw(null)} />}
      {nieuw === 'kortingen' && <KortingSheet bestaand={null} onSluit={() => setNieuw(null)} />}
    </div>
  )
}
