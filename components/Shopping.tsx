"use client";
import { useMemo, useRef, useState } from "react";
import { neededByItem, visibleWeekItems } from "@/lib/compute";
import {
  CATEGORIES, UNITS, dayLabel, fmtAmount, guessCategory, nameKey,
  type Category, type IngredientMemory, type Item, type Source, type WeekState,
} from "@/lib/types";
import type { Mutate } from "./App";
import { CategoryIcon, IconCart, IconCupboard, IconPlus, IconTrash } from "./Icons";
import { Empty } from "./ui";
import Validate from "./Validate";

function amountOf(item: Item, people: number, needed?: number): string {
  if (item.quantity != null && item.quantity > 0) {
    return fmtAmount(item.per_person ? item.quantity * people : item.quantity, item.unit);
  }
  return needed ? fmtAmount(needed, item.unit) : "";
}

export default function Shopping({
  state,
  horizon,
  weekIdx,
  onSelectWeek,
  mutate,
  onValidated,
}: {
  state: WeekState;
  horizon: WeekState[];
  weekIdx: 0 | 1 | 2;
  onSelectWeek: (idx: 0 | 1 | 2) => void;
  mutate: Mutate;
  onValidated?: () => void;
}) {
  const needed = useMemo(() => neededByItem(state), [state]);
  const visible = useMemo(() => visibleWeekItems(state), [state]);

  const memoryMap = useMemo(() => {
    const m: Record<string, IngredientMemory> = {};
    for (const r of state.memory) m[r.name_key] = r;
    return m;
  }, [state.memory]);

  const [view, setView] = useState<Source>("courses");
  const [openId, setOpenId] = useState<string | null>(null);

  const people = state.week.default_people;
  const courses = visible.filter((i) => i.source === "courses");
  const placard = visible.filter((i) => i.source === "placard");
  const leftToBuy = courses.filter((i) => !i.checked).length;
  const checkedCount = courses.filter((i) => i.checked).length;

  const sortItems = (list: Item[]) =>
    [...list].sort((a, b) => Number(a.checked) - Number(b.checked) || a.name.localeCompare(b.name, "fr"));

  const renderRow = (it: Item) => (
    <ItemRow
      key={it.id}
      item={it}
      people={people}
      needed={needed.get(it.id)}
      open={openId === it.id}
      onToggleOpen={() => setOpenId(openId === it.id ? null : it.id)}
      mutate={mutate}
    />
  );

  return (
    <div className="stack">
      {/* Choix de la semaine parmi les 3 semaines */}
      <div className="week-strip" role="tablist" aria-label="Semaine des courses">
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
      {/* Bascule Marché / Placard */}
      <div className="row-between" style={{ flexWrap: "wrap" }}>
        <div className="segmented" role="tablist" aria-label="Liste">
          <button
            type="button"
            role="tab"
            aria-selected={view === "courses"}
            className={view === "courses" ? "on" : ""}
            onClick={() => setView("courses")}
          >
            <IconCart size={16} />
            <span>Courses (Marché)</span>
            <span className="badge">{leftToBuy}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "placard"}
            className={view === "placard" ? "on" : ""}
            onClick={() => setView("placard")}
          >
            <IconCupboard size={16} />
            <span>Placard</span>
            <span className="badge">{placard.length}</span>
          </button>
        </div>

        {view === "courses" && checkedCount > 0 && (
          <button type="button" className="btn btn-soft btn-sm" onClick={() => mutate("items.uncheckAll")}>
            Tout décocher ({checkedCount})
          </button>
        )}
      </div>

      {/* Ajout rapide avec catégorie et quantité mémorisée */}
      <AddItem state={state} mutate={mutate} memory={memoryMap} source={view} />

      {/* Vue Courses (Marché) par catégorie */}
      {view === "courses" ? (
        courses.length === 0 ? (
          <section className="card">
            <Empty icon={<IconCart size={22} />} title="Aucun article dans les courses" />
          </section>
        ) : (
          CATEGORIES.map((cat) => {
            const list = sortItems(courses.filter((i) => i.category === cat.id));
            if (list.length === 0) return null;
            return (
              <section key={cat.id} className="aisle-card">
                <div className="aisle-head">
                  <h3 className="aisle-title">
                    <CategoryIcon category={cat.id} size={17} />
                    <span>{cat.label}</span>
                  </h3>
                  <span className="badge">{list.filter((i) => !i.checked).length}</span>
                </div>
                <ul className="shop-list">{list.map(renderRow)}</ul>
              </section>
            );
          })
        )
      ) : (
        /* Vue Placard */
        placard.length === 0 ? (
          <section className="card">
            <Empty icon={<IconCupboard size={22} />} title="Aucun article au placard" />
          </section>
        ) : (
          <section className="aisle-card">
            <div className="aisle-head">
              <h3 className="aisle-title">
                <IconCupboard size={17} />
                <span>Déjà à la maison</span>
              </h3>
              <span className="badge">{placard.length}</span>
            </div>
            <ul className="shop-list">{sortItems(placard).map(renderRow)}</ul>
          </section>
        )
      )}

      {/* Réinjection rapide d'ingrédients récents */}
      {state.recents.length > 0 && (
        <section className="card">
          <h3>Récents</h3>
          <ul className="chips">
            {state.recents.slice(0, 14).map((r) => (
              <li key={r.name_key}>
                <button type="button" className="chip" onClick={() => mutate("recent.add", { name_key: r.name_key })}>
                  <IconPlus size={14} />
                  <span>{r.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Validation finale et envoi Telegram */}
      <Validate state={state} horizon={horizon} onValidated={onValidated} />
    </div>
  );
}

function AddItem({
  state,
  mutate,
  memory,
  source,
}: {
  state: WeekState;
  mutate: Mutate;
  memory: Record<string, IngredientMemory>;
  source: Source;
}) {
  const [name, setName] = useState("");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState("");
  const [perPerson, setPerPerson] = useState(false);
  const [category, setCategory] = useState<Category | null>(null);
  const [busy, setBusy] = useState(false);
  const lastKey = useRef("");

  const resolvedCat: Category = category ?? (name.trim() ? (memory[nameKey(name)]?.category ?? guessCategory(name)) : "autre");

  function onName(v: string) {
    setName(v);
    const key = v.trim() ? nameKey(v) : "";
    const known = key ? memory[key] : undefined;
    if (known && lastKey.current !== key) {
      const refQty = known.qty_per_person ?? known.quantity;
      setQty(refQty ? String(refQty).replace(".", ",") : "");
      setUnit(known.unit);
      setPerPerson(known.qty_per_person != null ? true : known.per_person);
      setCategory(known.category);
    } else if (!known && lastKey.current) {
      setCategory(null);
    }
    lastKey.current = key;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const ok = await mutate("item.add", {
      name: name.trim(),
      quantity: qty.replace(",", ".") || null,
      unit,
      per_person: perPerson,
      source,
      category: resolvedCat,
      save_default: perPerson && !!qty.trim(),
    });
    setBusy(false);
    if (ok) {
      setName("");
      setQty("");
      setUnit("");
      setPerPerson(false);
      setCategory(null);
      lastKey.current = "";
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <div className="row-wrap">
        <label className="sr-only" htmlFor="shop-add-name">Ajouter un produit</label>
        <input
          id="shop-add-name"
          className="input"
          style={{ flex: 1, minWidth: "160px" }}
          placeholder={source === "courses" ? "Ajouter aux courses…" : "Ajouter au placard…"}
          list="memory-names"
          value={name}
          onChange={(e) => onName(e.target.value)}
          maxLength={80}
          autoComplete="off"
        />
        <datalist id="memory-names">
          {state.memory.map((r) => <option key={r.name_key} value={r.name} />)}
        </datalist>
      </div>

      {name.trim() && (
        <>
          <div className="row-wrap">
            <input
              className="input input-sm input-qty"
              inputMode="decimal"
              placeholder="Qté"
              aria-label="Quantité"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
            <select className="input input-sm input-unit" aria-label="Unité" value={unit} onChange={(e) => setUnit(e.target.value)}>
              {UNITS.map((u) => <option key={u} value={u}>{u || "unité"}</option>)}
            </select>
            <select
              className="input input-sm"
              style={{ flex: 1, minWidth: "135px" }}
              aria-label="Catégorie"
              value={resolvedCat}
              onChange={(e) => setCategory(e.target.value as Category)}
            >
              {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </div>

          <div className="row-between">
            <label className="check-label">
              <input type="checkbox" checked={perPerson} onChange={(e) => setPerPerson(e.target.checked)} />
              <span>Par personne</span>
            </label>
            <button className="btn btn-primary btn-sm" disabled={busy}>
              <IconPlus size={16} />
              <span>Ajouter</span>
            </button>
          </div>
        </>
      )}
    </form>
  );
}

function ItemRow({
  item,
  people,
  needed,
  open,
  onToggleOpen,
  mutate,
}: {
  item: Item;
  people: number;
  needed?: number;
  open: boolean;
  onToggleOpen: () => void;
  mutate: Mutate;
}) {
  const qtyText = amountOf(item, people, needed);
  const inCourses = item.source === "courses";

  function remove() {
    if (needed && needed > 0) {
      if (!confirm(`Supprimer « ${item.name} » des courses et des plats de la semaine ?`)) return;
    }
    mutate("item.delete", { id: item.id });
  }

  return (
    <li className={item.checked && inCourses ? "shop-item done" : "shop-item"}>
      <div className="shop-row">
        <div className="shop-top">
          {inCourses ? (
            <label className="shop-check">
              <input
                type="checkbox"
                checked={item.checked}
                onChange={(e) => mutate("item.update", { id: item.id, checked: e.target.checked })}
              />
              <span className="sr-only">Cocher {item.name}</span>
            </label>
          ) : (
            <span className="shop-check" aria-hidden="true" style={{ color: "var(--ink-2)" }}>
              <IconCupboard size={18} />
            </span>
          )}

          <button type="button" className="shop-main" onClick={onToggleOpen} aria-expanded={open}>
            <span className="shop-name">{item.name}</span>
          </button>

          {qtyText && <span className="shop-qty">{qtyText}</span>}
        </div>

        <div className="shop-actions">
          {/* Changement direct de catégorie depuis la liste */}
          <select
            className="cat-mini"
            aria-label={`Catégorie de ${item.name}`}
            value={item.category}
            onChange={(e) => mutate("item.update", { id: item.id, category: e.target.value as Category })}
          >
            {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>

          {/* Bascule directe Courses ↔ Placard sans supprimer du plat */}
          <button
            type="button"
            className={inCourses ? "move-btn" : "move-btn to-courses"}
            title={inCourses ? "Basculer dans le Placard" : "Renvoyer dans les Courses"}
            aria-label={inCourses ? `Mettre ${item.name} au placard` : `Remettre ${item.name} dans les courses`}
            onClick={() => mutate("item.update", { id: item.id, source: inCourses ? "placard" : "courses" })}
          >
            {inCourses ? <IconCupboard size={15} /> : <IconCart size={15} />}
            <span>{inCourses ? "Placard" : "Courses"}</span>
          </button>

          {/* Suppression directe */}
          <button
            type="button"
            className="icon-btn sm danger"
            title={`Supprimer ${item.name}`}
            aria-label={`Supprimer ${item.name}`}
            onClick={remove}
          >
            <IconTrash size={16} />
          </button>
        </div>
      </div>

      {open && <ItemEditor item={item} needed={needed} mutate={mutate} onClose={onToggleOpen} />}
    </li>
  );
}

function ItemEditor({
  item,
  needed,
  mutate,
  onClose,
}: {
  item: Item;
  needed?: number;
  mutate: Mutate;
  onClose: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [qty, setQty] = useState(item.quantity?.toString().replace(".", ",") ?? "");
  const [unit, setUnit] = useState(item.unit);
  const [perPerson, setPerPerson] = useState(item.per_person);
  const [category, setCategory] = useState<Category>(item.category);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const ok = await mutate("item.update", {
      id: item.id,
      name: name.trim(),
      quantity: qty.replace(",", ".") || null,
      unit,
      per_person: perPerson,
      category,
      save_default: perPerson && !!qty.trim(),
    });
    if (ok) onClose();
  }

  return (
    <form className="shop-editor" onSubmit={save}>
      <div className="row-wrap">
        <input className="input input-sm" style={{ flex: 1 }} aria-label="Nom" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        <select className="input input-sm" style={{ minWidth: "140px" }} aria-label="Catégorie" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
          {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </div>
      <div className="row-wrap">
        <input
          className="input input-sm input-qty"
          inputMode="decimal"
          placeholder={needed ? fmtAmount(needed, "") : "Qté"}
          aria-label="Quantité"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
        />
        <select className="input input-sm input-unit" aria-label="Unité" value={unit} onChange={(e) => setUnit(e.target.value)}>
          {(UNITS.includes(unit) ? UNITS : [...UNITS, unit]).map((u) => <option key={u} value={u}>{u || "unité"}</option>)}
        </select>
        <label className="check-label">
          <input type="checkbox" checked={perPerson} onChange={(e) => setPerPerson(e.target.checked)} />
          <span>Par pers.</span>
        </label>
      </div>
      <div className="row-between">
        <button
          type="button"
          className="btn btn-danger btn-sm"
          onClick={() => confirm(`Supprimer « ${item.name} » ?`) && mutate("item.delete", { id: item.id })}
        >
          <IconTrash size={15} /> Supprimer
        </button>
        <div className="row-wrap">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary btn-sm">Enregistrer</button>
        </div>
      </div>
    </form>
  );
}
