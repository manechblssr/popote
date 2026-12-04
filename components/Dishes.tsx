"use client";
import { useMemo, useRef, useState } from "react";
import { dishTitle } from "@/lib/compute";
import {
  CATEGORIES, DAYS, MEALS, UNITS, dayLabel, dayName, fmtAmount, foodKey, guessCategory, nameKey,
  type Category, type Dish, type DraftIngredient, type LibraryDish, type LibraryWeek, type WeekState,
} from "@/lib/types";
import type { Mutate } from "./App";
import {
  CategoryIcon, IconArrowRight, IconBookmark, IconCheck, IconCopy,
  IconDish, IconEdit, IconHistory, IconPlus, IconSearch, IconTrash, IconX,
} from "./Icons";
import { Empty } from "./ui";

const parseQty = (v: string) => {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : 0;
};
const showQty = (n: number) => (n ? String(n).replace(".", ",") : "");

interface CatalogEntry {
  key: string;
  name: string;
  qty_per_person: number;
  unit: string;
  source: "courses" | "placard";
  category: Category;
  uses: number;
}

/** Fusionne mémoire, articles de la semaine et ingrédients de base pour l'auto-complétion (sans doublons). */
function useIngredientCatalog(state: WeekState): CatalogEntry[] {
  return useMemo(() => {
    const map = new Map<string, CatalogEntry>();
    for (const st of state.staples) {
      const k = foodKey(st.name);
      map.set(k, {
        key: k,
        name: st.name,
        qty_per_person: st.qty_per_person,
        unit: st.unit,
        source: st.theme === "epice" ? "placard" : "courses",
        category: guessCategory(st.name),
        uses: 0,
      });
    }
    for (const m of state.memory) {
      const k = foodKey(m.name);
      const prev = map.get(k);
      const qpp = m.qty_per_person ?? (m.per_person && m.quantity ? m.quantity : prev?.qty_per_person ?? 0);
      map.set(k, {
        key: k,
        name: m.name,
        qty_per_person: qpp,
        unit: m.unit || prev?.unit || "",
        source: m.source,
        category: m.category,
        uses: Math.max(m.uses, prev?.uses ?? 0),
      });
    }
    for (const it of state.items) {
      const k = foodKey(it.name);
      const prev = map.get(k);
      map.set(k, {
        key: k,
        name: it.name,
        qty_per_person: prev?.qty_per_person ?? (it.per_person && it.quantity ? it.quantity : 0),
        unit: it.unit || prev?.unit || "",
        source: it.source,
        category: it.category,
        uses: (prev?.uses ?? 0) + 1,
      });
    }
    return [...map.values()].sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name, "fr"));
  }, [state.items, state.memory, state.staples]);
}

interface DraftRow extends DraftIngredient {
  baseQty: number;
  baseUnit: string;
}

/** Barre de recherche + auto-complétion + création directe d'un nouvel ingrédient. */
function IngredientSearch({
  catalog,
  selectedKeys,
  onPick,
}: {
  catalog: CatalogEntry[];
  selectedKeys: Set<string>;
  onPick: (ing: DraftRow) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [newQty, setNewQty] = useState("");
  const [newUnit, setNewUnit] = useState("g");
  const [newCat, setNewCat] = useState<Category | null>(null);
  const [newInCourses, setNewInCourses] = useState(true);

  const qKey = foodKey(query);
  const matches = useMemo(() => {
    if (!qKey) return catalog.filter((c) => !selectedKeys.has(c.key)).slice(0, 8);
    return catalog
      .filter((c) => !selectedKeys.has(c.key) && (c.key.includes(qKey) || nameKey(c.name).includes(nameKey(query))))
      .slice(0, 8);
  }, [catalog, qKey, query, selectedKeys]);

  const exactMatch = qKey ? catalog.some((c) => c.key === qKey) : true;
  const resolvedNewCat = newCat ?? (query.trim() ? guessCategory(query) : "autre");

  function pickExisting(c: CatalogEntry) {
    onPick({
      name: c.name,
      qty_per_person: c.qty_per_person,
      unit: c.unit,
      source: c.source,
      category: c.category,
      save_default: false,
      baseQty: c.qty_per_person,
      baseUnit: c.unit,
    });
    setQuery("");
    setNewCat(null);
    setOpen(false);
  }

  function createNew() {
    const clean = query.trim();
    if (!clean) return;
    const qty = parseQty(newQty);
    onPick({
      name: clean,
      qty_per_person: qty,
      unit: newUnit,
      source: newInCourses ? "courses" : "placard",
      category: resolvedNewCat,
      save_default: true,
      baseQty: qty,
      baseUnit: newUnit,
    });
    setQuery("");
    setNewQty("");
    setNewCat(null);
    setNewInCourses(true);
    setOpen(false);
  }

  return (
    <div className="stack-sm">
      <div className="search-box">
        <span className="search-icon"><IconSearch size={18} /></span>
        <input
          className="input"
          placeholder="Ajouter un ingrédient (recherche ou création)…"
          aria-label="Rechercher ou créer un ingrédient"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => { setQuery(e.target.value); setNewCat(null); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
            if (e.key === "Enter" && query.trim()) {
              e.preventDefault();
              if (matches.length === 1 && matches[0].key === qKey) pickExisting(matches[0]);
              else if (!exactMatch) createNew();
              else if (matches[0]) pickExisting(matches[0]);
            }
          }}
        />
      </div>

      {open && (matches.length > 0 || (query.trim() && !exactMatch)) && (
        <div className="suggest-list" role="listbox" aria-label="Suggestions d'ingrédients">
          {matches.map((c) => (
            <button key={c.key} type="button" className="suggest-item" role="option" aria-selected={false} onClick={() => pickExisting(c)}>
              <span className="suggest-main">
                <CategoryIcon category={c.category} size={15} />
                <span>{c.name}</span>
              </span>
              <span className="suggest-meta">
                {c.qty_per_person ? `${fmtAmount(c.qty_per_person, c.unit)}/pers.` : c.unit || "ajouter"}
              </span>
            </button>
          ))}

          {query.trim() && !exactMatch && (
            <div className="suggest-create">
              <div className="row-between">
                <strong className="small">Créer « {query.trim()} »</strong>
                <button type="button" className="icon-btn sm" aria-label="Fermer" onClick={() => setOpen(false)}>
                  <IconX size={16} />
                </button>
              </div>
              <div className="row-wrap">
                <input
                  className="input input-sm input-qty"
                  inputMode="decimal"
                  placeholder="Qté"
                  aria-label="Quantité par personne"
                  value={newQty}
                  onChange={(e) => setNewQty(e.target.value)}
                />
                <select className="input input-sm input-unit" aria-label="Unité" value={newUnit} onChange={(e) => setNewUnit(e.target.value)}>
                  {UNITS.map((u) => <option key={u} value={u}>{u || "unité"}</option>)}
                </select>
                <select
                  className="input input-sm"
                  style={{ flex: 1, minWidth: "130px" }}
                  aria-label="Catégorie"
                  value={resolvedNewCat}
                  onChange={(e) => setNewCat(e.target.value as Category)}
                >
                  {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </div>
              <div className="row-between">
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={newInCourses}
                    onChange={(e) => setNewInCourses(e.target.checked)}
                  />
                  <span>À prendre dans les courses</span>
                </label>
                <button type="button" className="btn btn-primary btn-sm" onClick={createNew}>
                  <IconPlus size={15} /> Créer
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {!open && (
        <ul className="chips" aria-label="Ingrédients fréquents">
          {catalog.filter((c) => !selectedKeys.has(c.key)).slice(0, 8).map((c) => (
            <li key={c.key}>
              <button type="button" className="chip" onClick={() => pickExisting(c)}>
                <IconPlus size={14} />
                <span>{c.name}</span>
                {c.qty_per_person > 0 && <span className="chip-qty">{fmtAmount(c.qty_per_person, c.unit)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Dishes({
  state,
  horizon,
  weekIdx,
  onSelectWeek,
  mutate,
  onNext,
}: {
  state: WeekState;
  horizon: WeekState[];
  weekIdx: 0 | 1 | 2;
  onSelectWeek: (idx: 0 | 1 | 2) => void;
  mutate: Mutate;
  onNext: () => void;
}) {
  const catalog = useIngredientCatalog(state);
  const [name, setName] = useState("");
  const [draft, setDraft] = useState<DraftRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyTab, setHistoryTab] = useState<"weeks" | "dishes">("weeks");
  const [historyFilter, setHistoryFilter] = useState("");
  const [copyingWeek, setCopyingWeek] = useState<string | null>(null);
  const formRef = useRef<HTMLElement>(null);

  const selectedKeys = useMemo(() => new Set(draft.map((g) => foodKey(g.name))), [draft]);

  // Toutes les semaines enregistrées avec au moins un plat (passées + autres semaines de l'horizon)
  const savedWeeks = useMemo(() => {
    const byWs = new Map<string, LibraryWeek>();
    for (const w of state.library) byWs.set(w.week_start, w);
    for (const st of horizon) {
      if (st.dishes.length > 0 && !byWs.has(st.week.week_start)) {
        byWs.set(st.week.week_start, {
          week_start: st.week.week_start,
          dishes: st.dishes.map((d) => {
            const sl = st.slots.find((s) => s.id === d.slot_id);
            return {
              id: d.id,
              day: sl ? sl.day : null,
              meal: sl ? sl.meal : null,
              name: dishTitle(st, d),
              ingredients: st.ingredients
                .filter((i) => i.dish_id === d.id)
                .flatMap((ing) => {
                  const it = st.items.find((x) => x.id === ing.item_id);
                  if (!it) return [];
                  return [{ name: it.name, qty_per_person: ing.qty_per_person, unit: it.unit, source: it.source, category: it.category }];
                }),
            };
          }),
        });
      }
    }
    return [...byWs.values()].sort((a, b) => b.week_start.localeCompare(a.week_start));
  }, [state.library, horizon]);

  // Liste dédupliquée des plats créés les semaines précédentes
  const pastDishes = useMemo(() => {
    const seen = new Set<string>();
    const list: (LibraryDish & { weekStart: string })[] = [];
    for (const w of savedWeeks) {
      for (const d of w.dishes) {
        const sig = `${nameKey(d.name)}|${d.ingredients.map((i) => nameKey(i.name)).sort().join(",")}`;
        if (seen.has(sig)) continue;
        seen.add(sig);
        list.push({ ...d, weekStart: w.week_start });
      }
    }
    const q = nameKey(historyFilter);
    return q ? list.filter((d) => nameKey(d.name).includes(q) || d.ingredients.some((i) => nameKey(i.name).includes(q))) : list;
  }, [savedWeeks, historyFilter]);

  async function copyFullWeek(fromWs: string, toWs: string, targetIdx: 0 | 1 | 2) {
    setCopyingWeek(`${fromWs}->${toWs}`);
    const ok = await mutate("week.copy", { from: fromWs, to: toWs }, toWs);
    setCopyingWeek(null);
    if (ok) {
      onSelectWeek(targetIdx);
      setHistoryOpen(false);
    }
  }

  function addToDraft(row: DraftRow) {
    setDraft((prev) => (prev.some((x) => foodKey(x.name) === foodKey(row.name)) ? prev : [...prev, row]));
  }

  function loadInComposer(dishName: string, ings: DraftIngredient[]) {
    setName(dishName);
    setDraft(ings.map((g) => ({ ...g, save_default: false, baseQty: g.qty_per_person, baseUnit: g.unit })));
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() && draft.length === 0) return;
    setBusy(true);
    const ok = await mutate("dish.create", {
      name: name.trim(),
      ingredients: draft.map(({ name: n, qty_per_person, unit, source, category, save_default }) => ({
        name: n, qty_per_person, unit, source, category, save_default,
      })),
    });
    setBusy(false);
    if (ok) {
      setName("");
      setDraft([]);
    }
  }

  async function quickAddFromHistory(d: LibraryDish) {
    await mutate("dish.duplicate", { name: d.name, ingredients: d.ingredients });
  }

  return (
    <div className="stack">
      <div className="week-strip" role="tablist" aria-label="Semaine cible">
        {horizon.map((w, idx) => (
          <button
            key={w.week.week_start}
            type="button"
            role="tab"
            aria-selected={weekIdx === idx}
            className={weekIdx === idx ? "week-chip on" : "week-chip"}
            onClick={() => onSelectWeek(idx as 0 | 1 | 2)}
          >
            <span>Semaine {idx + 1}</span>
            <small>Ven. {dayLabel(w.week.week_start, 0)}</small>
          </button>
        ))}
      </div>

      <section className="card" ref={formRef}>
        <div className="row-between">
          <h2>Nouveau plat</h2>
          {savedWeeks.length > 0 && (
            <button type="button" className="btn btn-soft btn-sm" onClick={() => setHistoryOpen((v) => !v)}>
              <IconHistory size={16} />
              <span>Recharger ({savedWeeks.length} sem.)</span>
            </button>
          )}
        </div>

        <form className="stack-sm" onSubmit={submit}>
          <div className="field">
            <label htmlFor="dish-name" className="field-label">Nom du plat</label>
            <input
              id="dish-name"
              className="input"
              placeholder="Ex. Poulet curry, Pâtes bolognaise…"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
            />
          </div>

          <div className="field">
            <span className="field-label">Ingrédients (quantité par personne)</span>
            <IngredientSearch catalog={catalog} selectedKeys={selectedKeys} onPick={addToDraft} />
          </div>

          {draft.length > 0 && (
            <ul className="draft-list">
              {draft.map((g, i) => {
                const changed = g.qty_per_person !== g.baseQty || g.unit !== g.baseUnit;
                return (
                  <li key={nameKey(g.name)} className="draft-row">
                    <div className="draft-top">
                      <span className="draft-name">{g.name}</span>
                      <button
                        type="button"
                        className="icon-btn sm"
                        aria-label={`Retirer ${g.name}`}
                        onClick={() => setDraft((d) => d.filter((_, j) => j !== i))}
                      >
                        <IconX size={16} />
                      </button>
                    </div>
                    <div className="draft-controls">
                      <input
                        className="input input-sm input-qty"
                        inputMode="decimal"
                        placeholder="0"
                        aria-label={`Quantité par personne de ${g.name}`}
                        value={showQty(g.qty_per_person)}
                        onChange={(e) => {
                          const q = parseQty(e.target.value);
                          setDraft((d) => d.map((x, j) => (j === i ? { ...x, qty_per_person: q } : x)));
                        }}
                      />
                      <select
                        className="input input-sm input-unit"
                        aria-label={`Unité de ${g.name}`}
                        value={g.unit}
                        onChange={(e) => {
                          const u = e.target.value;
                          setDraft((d) => d.map((x, j) => (j === i ? { ...x, unit: u } : x)));
                        }}
                      >
                        {(UNITS.includes(g.unit) ? UNITS : [...UNITS, g.unit]).map((u) => (
                          <option key={u} value={u}>{u || "unité"}</option>
                        ))}
                      </select>
                      <span className="muted small">/ pers.</span>
                      <label className="check-label" style={{ minHeight: "34px", fontSize: "0.84rem" }}>
                        <input
                          type="checkbox"
                          checked={g.source === "courses"}
                          onChange={(e) => {
                            const src = e.target.checked ? "courses" : "placard";
                            setDraft((d) => d.map((x, j) => (j === i ? { ...x, source: src } : x)));
                          }}
                        />
                        <span>Courses</span>
                      </label>
                      {changed && (
                        <button
                          type="button"
                          className={g.save_default ? "save-default-btn on" : "save-default-btn"}
                          aria-pressed={!!g.save_default}
                          onClick={() => setDraft((d) => d.map((x, j) => (j === i ? { ...x, save_default: !x.save_default } : x)))}
                        >
                          <IconBookmark size={13} />
                          <span>{g.save_default ? "Par défaut" : "Mémoriser"}</span>
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <button className="btn btn-primary btn-block" disabled={busy || (!name.trim() && draft.length === 0)}>
            <IconPlus size={18} />
            <span>{busy ? "Création…" : "Ajouter le plat"}</span>
          </button>
        </form>
      </section>

      {historyOpen && savedWeeks.length > 0 && (
        <section className="card">
          <div className="row-between">
            <h2>Recharger depuis l'historique</h2>
            <button type="button" className="icon-btn sm" aria-label="Fermer l'historique" onClick={() => setHistoryOpen(false)}>
              <IconX size={18} />
            </button>
          </div>

          <div className="segmented" role="tablist" aria-label="Mode de réutilisation">
            <button
              type="button"
              role="tab"
              aria-selected={historyTab === "weeks"}
              className={historyTab === "weeks" ? "on" : ""}
              onClick={() => setHistoryTab("weeks")}
            >
              Semaine complète ({savedWeeks.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={historyTab === "dishes"}
              className={historyTab === "dishes" ? "on" : ""}
              onClick={() => setHistoryTab("dishes")}
            >
              Plat par plat ({pastDishes.length})
            </button>
          </div>

          {historyTab === "weeks" ? (
            <ul className="library-list">
              {savedWeeks.map((w) => (
                <li key={w.week_start} className="draft-row">
                  <div className="row-between" style={{ flexWrap: "wrap" }}>
                    <div className="library-info">
                      <span className="library-name">
                        Semaine du {dayName(w.week_start, 0).toLowerCase()} {dayLabel(w.week_start, 0)}
                      </span>
                      <span className="library-sub">
                        {w.dishes.length} plat{w.dishes.length > 1 ? "s" : ""} · {w.dishes.map((d) => d.name).join(", ")}
                      </span>
                    </div>
                  </div>
                  <div className="row-wrap">
                    <span className="muted small">Mettre sur :</span>
                    {horizon.map((target, idx) => {
                      const same = target.week.week_start === w.week_start;
                      const key = `${w.week_start}->${target.week.week_start}`;
                      return (
                        <button
                          key={target.week.week_start}
                          type="button"
                          className={idx === weekIdx ? "btn btn-primary btn-sm" : "btn btn-soft btn-sm"}
                          disabled={same || copyingWeek !== null}
                          onClick={() => copyFullWeek(w.week_start, target.week.week_start, idx as 0 | 1 | 2)}
                        >
                          {copyingWeek === key ? "Copie…" : `Semaine ${idx + 1} (${dayLabel(target.week.week_start, 0)})`}
                        </button>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <>
              {pastDishes.length > 4 && (
                <div className="search-box">
                  <span className="search-icon"><IconSearch size={17} /></span>
                  <input
                    className="input input-sm"
                    placeholder="Filtrer un plat…"
                    value={historyFilter}
                    onChange={(e) => setHistoryFilter(e.target.value)}
                  />
                </div>
              )}
              <ul className="library-list">
                {pastDishes.slice(0, 20).map((d) => (
                  <li key={d.id} className="library-row">
                    <div className="library-info">
                      <span className="library-name">{d.name}</span>
                      <span className="library-sub">
                        {d.ingredients.map((g) => (g.qty_per_person ? `${g.name} (${fmtAmount(g.qty_per_person, g.unit)})` : g.name)).join(" · ")}
                      </span>
                    </div>
                    <div className="library-btns">
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        title="Charger dans le formulaire pour modifier"
                        onClick={() => { loadInComposer(d.name, d.ingredients); setHistoryOpen(false); }}
                      >
                        <IconEdit size={15} />
                      </button>
                      <button type="button" className="btn btn-ink btn-sm" onClick={() => quickAddFromHistory(d)}>
                        <IconPlus size={15} /> Ajouter
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <div className="section-head">
        <h2>Plats de la semaine</h2>
        <span className="badge">{state.dishes.length}</span>
      </div>

      {state.dishes.length === 0 ? (
        <section className="card">
          <Empty
            icon={<IconDish size={22} />}
            title="Aucun plat pour cette semaine"
            action={pastDishes.length > 0 ? (
              <button type="button" className="btn btn-soft btn-sm" onClick={() => setHistoryOpen(true)}>
                <IconHistory size={16} /> Reprendre un plat précédent
              </button>
            ) : undefined}
          />
        </section>
      ) : (
        state.dishes.map((dish) => (
          <DishCard
            key={dish.id}
            dish={dish}
            state={state}
            catalog={catalog}
            mutate={mutate}
            onDuplicate={(title, ings) => loadInComposer(title, ings)}
          />
        ))
      )}

      <div className="step-footer">
        <button type="button" className="btn btn-ink btn-lg btn-block" onClick={onNext}>
          <span>Passer au Planning</span>
          <IconArrowRight size={19} />
        </button>
      </div>
    </div>
  );
}

function DishCard({
  dish,
  state,
  catalog,
  mutate,
  onDuplicate,
}: {
  dish: Dish;
  state: WeekState;
  catalog: CatalogEntry[];
  mutate: Mutate;
  onDuplicate: (name: string, ings: DraftIngredient[]) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [titleInput, setTitleInput] = useState(dishTitle(state, dish));
  const ings = state.ingredients.filter((i) => i.dish_id === dish.id);
  const slot = state.slots.find((s) => s.id === dish.slot_id);

  const selectedKeys = useMemo(
    () => new Set(ings.map((ing) => foodKey(state.items.find((x) => x.id === ing.item_id)?.name ?? ""))),
    [ings, state.items],
  );

  function buildDraftList(): DraftIngredient[] {
    return ings.flatMap((ing) => {
      const it = state.items.find((x) => x.id === ing.item_id);
      if (!it) return [];
      return [{ name: it.name, qty_per_person: ing.qty_per_person, unit: it.unit, source: it.source, category: it.category }];
    });
  }

  async function saveTitle() {
    const clean = titleInput.trim();
    if (clean && clean !== dish.name) await mutate("dish.update", { id: dish.id, name: clean });
  }

  return (
    <article className="card">
      <div className="dish-card-head">
        <div className="stack-sm" style={{ flex: 1, minWidth: 0, gap: "6px" }}>
          {editing ? (
            <input
              className="input input-sm"
              aria-label="Nom du plat"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
            />
          ) : (
            <h3>{dishTitle(state, dish)}</h3>
          )}
          <div className="row-wrap">
            {slot ? (
              <span className={slot.active ? "badge badge-ok" : "badge badge-accent"}>
                {DAYS[slot.day]} {MEALS[slot.meal].toLowerCase()}{!slot.active ? " (inactif)" : ""}
              </span>
            ) : (
              <span className="badge">À placer</span>
            )}
          </div>
        </div>

        <div className="dish-card-actions">
          <button
            type="button"
            className="icon-btn sm"
            title="Modifier ce plat"
            aria-label={`Modifier ${dishTitle(state, dish)}`}
            onClick={() => { setTitleInput(dishTitle(state, dish)); setEditing((v) => !v); }}
          >
            {editing ? <IconCheck size={17} /> : <IconEdit size={17} />}
          </button>
          <button
            type="button"
            className="icon-btn sm"
            title="Dupliquer"
            aria-label={`Dupliquer ${dishTitle(state, dish)}`}
            onClick={() => onDuplicate(dishTitle(state, dish), buildDraftList())}
          >
            <IconCopy size={17} />
          </button>
          <button
            type="button"
            className="icon-btn sm danger"
            title="Supprimer"
            aria-label={`Supprimer ${dishTitle(state, dish)}`}
            onClick={() => confirm(`Supprimer « ${dishTitle(state, dish)} » ?`) && mutate("dish.delete", { id: dish.id })}
          >
            <IconTrash size={17} />
          </button>
        </div>
      </div>

      {!editing ? (
        ings.length > 0 && (
          <div className="dish-ing-pills">
            {ings.map((ing) => {
              const item = state.items.find((x) => x.id === ing.item_id);
              if (!item) return null;
              return (
                <span key={ing.id} className="dish-ing-pill">
                  <span>{item.name}</span>
                  {ing.qty_per_person > 0 && <strong>{fmtAmount(ing.qty_per_person, item.unit)}/p</strong>}
                </span>
              );
            })}
          </div>
        )
      ) : (
        <div className="stack-sm">
          <ul className="draft-list">
            {ings.map((ing) => {
              const item = state.items.find((x) => x.id === ing.item_id);
              if (!item) return null;
              return (
                <EditableIngRow
                  key={ing.id}
                  dishId={dish.id}
                  ingId={ing.id}
                  itemId={item.id}
                  name={item.name}
                  qty={ing.qty_per_person}
                  unit={item.unit}
                  inCourses={item.source === "courses"}
                  mutate={mutate}
                />
              );
            })}
          </ul>
          <IngredientSearch
            catalog={catalog}
            selectedKeys={selectedKeys}
            onPick={(row) => mutate("ing.set", {
              dish_id: dish.id,
              name: row.name,
              qty_per_person: row.qty_per_person,
              unit: row.unit,
              source: row.source,
              category: row.category,
              save_default: row.save_default,
            })}
          />
        </div>
      )}
    </article>
  );
}

function EditableIngRow({
  dishId,
  ingId,
  itemId,
  name,
  qty,
  unit,
  inCourses,
  mutate,
}: {
  dishId: string;
  ingId: string;
  itemId: string;
  name: string;
  qty: number;
  unit: string;
  inCourses: boolean;
  mutate: Mutate;
}) {
  const [val, setVal] = useState(showQty(qty));
  const [u, setU] = useState(unit);
  const [savedDefault, setSavedDefault] = useState(false);

  async function commit(saveDefault = false) {
    const n = parseQty(val);
    await mutate("ing.set", { dish_id: dishId, item_id: itemId, qty_per_person: n, unit: u, save_default: saveDefault });
    if (saveDefault) {
      setSavedDefault(true);
      setTimeout(() => setSavedDefault(false), 1800);
    }
  }

  return (
    <li className="draft-row">
      <div className="draft-top">
        <span className="draft-name">{name}</span>
        <button type="button" className="icon-btn sm" aria-label={`Retirer ${name}`} onClick={() => mutate("ing.delete", { id: ingId })}>
          <IconX size={16} />
        </button>
      </div>
      <div className="draft-controls">
        <input
          className="input input-sm input-qty"
          inputMode="decimal"
          value={val}
          aria-label={`Quantité par personne de ${name}`}
          onChange={(e) => setVal(e.target.value)}
          onBlur={() => commit(false)}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
        />
        <select
          className="input input-sm input-unit"
          aria-label={`Unité de ${name}`}
          value={u}
          onChange={(e) => {
            setU(e.target.value);
            mutate("ing.set", { dish_id: dishId, item_id: itemId, qty_per_person: parseQty(val), unit: e.target.value });
          }}
        >
          {(UNITS.includes(u) ? UNITS : [...UNITS, u]).map((opt) => (
            <option key={opt} value={opt}>{opt || "unité"}</option>
          ))}
        </select>
        <span className="muted small">/ pers.</span>
        <label className="check-label" style={{ minHeight: "34px", fontSize: "0.84rem" }}>
          <input
            type="checkbox"
            checked={inCourses}
            onChange={(e) => mutate("item.update", { id: itemId, source: e.target.checked ? "courses" : "placard" })}
          />
          <span>Courses</span>
        </label>
        <button
          type="button"
          className={savedDefault ? "save-default-btn on" : "save-default-btn"}
          onClick={() => commit(true)}
          title="Mettre à jour la quantité enregistrée par défaut"
        >
          <IconBookmark size={13} />
          <span>{savedDefault ? "Enregistré" : "Par défaut"}</span>
        </button>
      </div>
    </li>
  );
}
