"use client";
import { useMemo, useState } from "react";
import { dishTitle, eatersLabel, excludedFor, headcount, ingredientPeople } from "@/lib/compute";
import { DAYS, MEALS, dayLabel, dayName, fmtAmount, nameKey, type Dish, type LibraryWeek, type Meal, type Slot, type WeekState } from "@/lib/types";
import type { Mutate } from "./App";
import {
  IconArrowRight, IconCalendar, IconCheck, IconDish, IconHistory, IconMoon, IconSliders, IconSun, IconUsers, IconX,
} from "./Icons";
import { Empty, Stepper } from "./ui";

const MEAL_ORDER: Meal[] = ["lunch", "dinner"];
const WEEK_TITLES = ["Semaine 1", "Semaine 2", "Semaine 3"];

export default function Planning({
  horizon,
  mutate,
  me,
  onGoDishes,
  onNext,
}: {
  horizon: WeekState[];
  mutate: Mutate;
  me: string;
  onGoDishes: () => void;
  onNext: () => void;
}) {
  const [filterIdx, setFilterIdx] = useState<"all" | 0 | 1 | 2>("all");

  // Tous les plats créés sur les 3 semaines, utilisables sur n'importe quel créneau
  const allHorizonDishes = useMemo(() => {
    const out: { dish: Dish; state: WeekState; weekIdx: number; title: string }[] = [];
    horizon.forEach((st, idx) => {
      st.dishes.forEach((d) => out.push({ dish: d, state: st, weekIdx: idx, title: dishTitle(st, d) }));
    });
    return out;
  }, [horizon]);

  const visibleWeeks = filterIdx === "all"
    ? horizon.map((st, idx) => ({ st, idx }))
    : [{ st: horizon[filterIdx], idx: filterIdx }];

  return (
    <div className="stack">
      {/* Sélecteur de vue sur 3 semaines */}
      <div className="row-between" style={{ flexWrap: "wrap" }}>
        <div className="segmented" role="tablist" aria-label="Période du planning">
          <button type="button" role="tab" aria-selected={filterIdx === "all"} className={filterIdx === "all" ? "on" : ""} onClick={() => setFilterIdx("all")}>
            3 semaines
          </button>
          {horizon.map((w, idx) => (
            <button
              key={w.week.week_start}
              type="button"
              role="tab"
              aria-selected={filterIdx === idx}
              className={filterIdx === idx ? "on" : ""}
              onClick={() => setFilterIdx(idx as 0 | 1 | 2)}
            >
              S{idx + 1} · {dayLabel(w.week.week_start, 0)}
            </button>
          ))}
        </div>
      </div>

      {visibleWeeks.map(({ st, idx }) => (
        <WeekPlanningBlock
          key={st.week.week_start}
          state={st}
          horizon={horizon}
          weekIndex={idx}
          allHorizonDishes={allHorizonDishes}
          mutate={mutate}
          me={me}
          onGoDishes={onGoDishes}
        />
      ))}

      <div className="step-footer">
        <button type="button" className="btn btn-ink btn-lg btn-block" onClick={onNext}>
          <span>Voir les Courses</span>
          <IconArrowRight size={19} />
        </button>
      </div>
    </div>
  );
}

function WeekPlanningBlock({
  state,
  horizon,
  weekIndex,
  allHorizonDishes,
  mutate,
  me,
  onGoDishes,
}: {
  state: WeekState;
  horizon: WeekState[];
  weekIndex: number;
  allHorizonDishes: { dish: Dish; state: WeekState; weekIdx: number; title: string }[];
  mutate: Mutate;
  me: string;
  onGoDishes: () => void;
}) {
  const { week, slots, dishes, attendance } = state;
  const ws = week.week_start;
  const active = slots.filter((s) => s.active);
  const preset = active.length === 13 && !slots.find((s) => s.day === 0 && s.meal === "lunch")?.active
    ? "both"
    : active.length === 7 && active.every((s) => s.meal === "dinner")
      ? "dinner"
      : "custom";
  const [showConfig, setShowConfig] = useState(weekIndex === 0);
  const [showReload, setShowReload] = useState(false);
  const [reloadingFrom, setReloadingFrom] = useState<string | null>(null);
  const [customizeDays, setCustomizeDays] = useState(false);

  const reloadableWeeks = useMemo(() => {
    const byWs = new Map<string, LibraryWeek>();
    for (const w of state.library) {
      if (w.week_start !== ws && w.dishes.length > 0) byWs.set(w.week_start, w);
    }
    for (const other of horizon) {
      if (other.week.week_start !== ws && other.dishes.length > 0 && !byWs.has(other.week.week_start)) {
        byWs.set(other.week.week_start, {
          week_start: other.week.week_start,
          dishes: other.dishes.map((d) => ({ id: d.id, day: null, meal: null, name: dishTitle(other, d), ingredients: [] })),
        });
      }
    }
    return [...byWs.values()].sort((a, b) => b.week_start.localeCompare(a.week_start));
  }, [state.library, horizon, ws]);

  async function reloadWeek(fromWs: string) {
    setReloadingFrom(fromWs);
    const ok = await mutate("week.copy", { from: fromWs, to: ws }, ws);
    setReloadingFrom(null);
    if (ok) setShowReload(false);
  }

  const myKey = nameKey(me);
  const mySlots = new Set(attendance.filter((a) => a.name_key === myKey).map((a) => a.slot_id));
  const myCount = active.filter((s) => mySlots.has(s.id)).length;

  const unassignedLocal = dishes.filter((d) => !d.slot_id);
  const otherDishes = allHorizonDishes.filter((x) => !(x.weekIdx === weekIndex && !x.dish.slot_id));

  async function assignDish(slotId: string, value: string) {
    if (!value) return;
    const [mode, dishId] = value.split(":");
    if (mode === "move") {
      await mutate("dish.update", { id: dishId, slot_id: slotId }, ws);
    } else if (mode === "dup") {
      await mutate("dish.duplicate", { id: dishId, slot_id: slotId }, ws);
    }
  }

  return (
    <section className="week-block" aria-label={`${WEEK_TITLES[weekIndex]} du ${dayLabel(ws, 0)}`}>
      {/* En-tête de semaine + présences rapides + paramètres */}
      <div className="week-banner">
        <div className="row-between" style={{ flexWrap: "wrap" }}>
          <div>
            <h2>{WEEK_TITLES[weekIndex]} · Ven. {dayLabel(ws, 0)} soir – Jeu. {dayLabel(ws, 6)}</h2>
            <p className="muted small">
              {me} : {myCount}/{active.length} repas cochés
            </p>
          </div>
          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-soft btn-sm"
              disabled={myCount === active.length || active.length === 0}
              onClick={() => mutate("attend.all", { present: true }, ws)}
            >
              <IconCheck size={14} /> Tous ({me})
            </button>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              disabled={myCount === 0}
              onClick={() => mutate("attend.all", { present: false }, ws)}
            >
              Aucun
            </button>
            {reloadableWeeks.length > 0 && (
              <button
                type="button"
                className={showReload ? "btn btn-ink btn-sm" : "btn btn-soft btn-sm"}
                aria-expanded={showReload}
                onClick={() => setShowReload((v) => !v)}
              >
                <IconHistory size={15} />
                <span>Recharger</span>
              </button>
            )}
            <button
              type="button"
              className={showConfig ? "btn btn-ink btn-sm" : "btn btn-ghost btn-sm"}
              aria-expanded={showConfig}
              onClick={() => setShowConfig((v) => !v)}
            >
              <IconSliders size={15} />
              <span>Créneaux</span>
            </button>
          </div>
        </div>

        {showReload && reloadableWeeks.length > 0 && (
          <div className="stack-sm" style={{ paddingTop: "8px", borderTop: "1px solid var(--line)" }}>
            <strong className="small">Recharger une semaine complète sur {WEEK_TITLES[weekIndex]} :</strong>
            <ul className="library-list">
              {reloadableWeeks.map((rw) => (
                <li key={rw.week_start} className="library-row">
                  <div className="library-info">
                    <span className="library-name">
                      Semaine du {dayName(rw.week_start, 0).toLowerCase()} {dayLabel(rw.week_start, 0)}
                    </span>
                    <span className="library-sub">
                      {rw.dishes.length} plat{rw.dishes.length > 1 ? "s" : ""} · {rw.dishes.map((d) => d.name).join(", ")}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={reloadingFrom !== null}
                    onClick={() => reloadWeek(rw.week_start)}
                  >
                    {reloadingFrom === rw.week_start ? "Copie…" : "Charger ici"}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {showConfig && (
          <div className="config-bar" style={{ paddingTop: "6px", borderTop: "1px solid var(--line)" }}>
            <div className="row-between">
              <div className="row-wrap">
                <IconUsers size={17} />
                <strong className="small">Estimation par défaut</strong>
              </div>
              <Stepper
                compact
                label={`Estimation ${WEEK_TITLES[weekIndex]}`}
                value={week.default_people}
                onChange={(v) => mutate("week.update", { default_people: v }, ws)}
              />
            </div>

            <div className="row-between" style={{ flexWrap: "wrap" }}>
              <div className="segmented" role="radiogroup" aria-label="Créneaux actifs">
                <button
                  type="button"
                  role="radio"
                  aria-checked={preset === "both"}
                  className={preset === "both" ? "on" : ""}
                  onClick={() => mutate("slots.preset", { preset: "both" }, ws)}
                >
                  Midi et Soir
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={preset === "dinner"}
                  className={preset === "dinner" ? "on" : ""}
                  onClick={() => mutate("slots.preset", { preset: "dinner" }, ws)}
                >
                  Soir uniquement
                </button>
              </div>
              <button
                type="button"
                className={customizeDays ? "btn btn-ink btn-sm" : "btn btn-soft btn-sm"}
                onClick={() => setCustomizeDays((v) => !v)}
              >
                Par jour
              </button>
            </div>

            {customizeDays && (
              <ul className="slot-matrix" aria-label="Activation par jour">
                {DAYS.map((d, day) => (
                  <li key={d} className="slot-matrix-col">
                    <span className="slot-matrix-day">{d.slice(0, 3)}</span>
                    {MEAL_ORDER.map((meal) => {
                      // La semaine commence le vendredi soir
                      if (day === 0 && meal === "lunch") {
                        return <span key={meal} style={{ minHeight: "38px" }} aria-hidden="true" />;
                      }
                      const s = slots.find((x) => x.day === day && x.meal === meal);
                      if (!s) return null;
                      return (
                        <button
                          key={meal}
                          type="button"
                          className={s.active ? "slot-toggle on" : "slot-toggle"}
                          aria-pressed={s.active}
                          aria-label={`${d} ${MEALS[meal]}`}
                          onClick={() => mutate("slot.update", { id: s.id, active: !s.active }, ws)}
                        >
                          {meal === "lunch" ? "Midi" : "Soir"}
                        </button>
                      );
                    })}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Jours de la semaine : Vendredi soir → Jeudi */}
      {active.length === 0 ? (
        <div className="card">
          <Empty
            icon={<IconCalendar size={20} />}
            title="Aucun créneau actif sur cette semaine"
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={() => mutate("slots.preset", { preset: "dinner" }, ws)}>
                Activer les soirs
              </button>
            }
          />
        </div>
      ) : (
        DAYS.map((dayLabelName, day) => {
          const daySlots = MEAL_ORDER
            .map((m) => active.find((s) => s.day === day && s.meal === m))
            .filter((s): s is Slot => {
              if (!s) return false;
              // Masque vendredi midi sauf si un plat y est déjà posé
              if (day === 0 && s.meal === "lunch" && !dishes.some((d) => d.slot_id === s.id)) return false;
              return true;
            });
          if (daySlots.length === 0) return null;

          return (
            <div key={`${ws}-${dayLabelName}`} className="day-section">
              <div className="day-heading">
                <h3>{dayLabelName}</h3>
                <span>{dayLabel(ws, day)}</span>
              </div>

              <div className="meal-grid">
                {daySlots.map((slot) => {
                  const hc = headcount(state, slot.id);
                  const here = mySlots.has(slot.id);
                  const slotDishes = dishes.filter((d) => d.slot_id === slot.id);

                  return (
                    <article key={slot.id} className="meal-card">
                      <div className="meal-head">
                        <span className="meal-tag">
                          {slot.meal === "lunch" ? <IconSun size={17} /> : <IconMoon size={16} />}
                          <span>{MEALS[slot.meal]}</span>
                        </span>

                        <span className={hc.estimated ? "badge" : "badge badge-ok"}>
                          {hc.estimated ? "≈ " : ""}{hc.count} pers.
                        </span>
                      </div>

                      {/* Présence individuelle (« Je mange ici ») + invités */}
                      <div className="presence-bar">
                        <button
                          type="button"
                          className={here ? "btn-here on" : "btn-here"}
                          aria-pressed={here}
                          onClick={() => mutate("attend.set", { slot_id: slot.id, present: !here }, ws)}
                        >
                          {here && <IconCheck size={15} />}
                          <span>{here ? "Je mange ici" : "Je mange ici"}</span>
                        </button>

                        <div className="meal-people">
                          <span className="meal-people-label">Invités</span>
                          <Stepper
                            compact
                            min={0}
                            max={30}
                            accent={(slot.guests ?? 0) > 0}
                            label={`Invités ${dayLabelName} ${MEALS[slot.meal]}`}
                            value={slot.guests ?? 0}
                            onChange={(v) => mutate("slot.update", { id: slot.id, guests: v }, ws)}
                          />
                        </div>
                      </div>

                      <p className="eaters-line">{eatersLabel(hc)}</p>

                      {/* Plats prévus + ingrédients calculés + « Pas pour moi » */}
                      {slotDishes.map((dish) => {
                        const ings = state.ingredients.filter((i) => i.dish_id === dish.id);
                        return (
                          <div key={dish.id} className="planned-dish">
                            <div className="planned-dish-top">
                              <span className="planned-dish-title">{dishTitle(state, dish)}</span>
                              <button
                                type="button"
                                className="icon-btn sm"
                                title="Retirer de ce créneau"
                                aria-label={`Retirer ${dishTitle(state, dish)}`}
                                onClick={() => mutate("dish.update", { id: dish.id, slot_id: null }, ws)}
                              >
                                <IconX size={16} />
                              </button>
                            </div>
                            {ings.length > 0 && (
                              <ul className="calc-list">
                                {ings.map((ing) => {
                                  const item = state.items.find((x) => x.id === ing.item_id);
                                  if (!item) return null;
                                  const people = ingredientPeople(state, dish, ing.id);
                                  const qty = ing.qty_per_person * people;
                                  const without = excludedFor(state, dish, ing.id);
                                  const mineExcluded = state.exclusions.some(
                                    (e) => e.ingredient_id === ing.id && e.name_key === myKey,
                                  );
                                  return (
                                    <li key={ing.id} className="calc-row">
                                      <div className="calc-row-top">
                                        <span>{item.name}</span>
                                        <strong>
                                          {ing.qty_per_person > 0
                                            ? (people > 0 ? fmtAmount(qty, item.unit) : "0")
                                            : "—"}
                                        </strong>
                                      </div>
                                      <div className="calc-row-sub">
                                        {without.length > 0 ? (
                                          <span className="sauf-pill">Sauf {without.join(", ")}</span>
                                        ) : (
                                          <span />
                                        )}
                                        <button
                                          type="button"
                                          className={mineExcluded ? "exclude-btn on" : "exclude-btn"}
                                          aria-pressed={mineExcluded}
                                          onClick={() => mutate("ing.exclude", { id: ing.id, excluded: !mineExcluded }, ws)}
                                        >
                                          {mineExcluded && <IconCheck size={13} />}
                                          <span>Je n'en mange pas</span>
                                        </button>
                                      </div>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </div>
                        );
                      })}

                      {allHorizonDishes.length === 0 ? (
                        <button type="button" className="btn btn-soft btn-sm btn-block" onClick={onGoDishes}>
                          <IconDish size={15} />
                          <span>Créer un plat (Étape 1)</span>
                        </button>
                      ) : (
                        <div className="assign-row">
                          <select
                            className="input input-sm"
                            aria-label={`Choisir un plat pour ${dayLabelName} ${MEALS[slot.meal]}`}
                            value=""
                            onChange={(e) => assignDish(slot.id, e.target.value)}
                          >
                            <option value="">
                              {slotDishes.length ? "+ Ajouter un autre plat…" : "Choisir un plat…"}
                            </option>
                            {unassignedLocal.length > 0 && (
                              <optgroup label="Plats de cette semaine (à placer)">
                                {unassignedLocal.map((d) => (
                                  <option key={d.id} value={`move:${d.id}`}>{dishTitle(state, d)}</option>
                                ))}
                              </optgroup>
                            )}
                            {otherDishes.length > 0 && (
                              <optgroup label="Autres plats des 3 semaines (dupliquer ici)">
                                {otherDishes.map((x) => (
                                  <option key={x.dish.id} value={`dup:${x.dish.id}`}>
                                    {x.title} (S{x.weekIdx + 1})
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          );
        })
      )}
    </section>
  );
}
