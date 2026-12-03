"use client";
import { useState } from "react";
import { dishTitle, headcount, ingredientPeople } from "@/lib/compute";
import { DAYS, MEALS, dayLabel, fmtAmount, type Meal, type Slot, type WeekState } from "@/lib/types";
import type { Mutate } from "./App";
import {
  IconArrowRight, IconCalendar, IconDish, IconMoon, IconPlus, IconSliders, IconSun, IconUsers, IconX,
} from "./Icons";
import { Empty, Stepper } from "./ui";

const MEAL_ORDER: Meal[] = ["lunch", "dinner"];

export default function Planning({
  state,
  mutate,
  onGoDishes,
  onNext,
}: {
  state: WeekState;
  mutate: Mutate;
  onGoDishes: () => void;
  onNext: () => void;
}) {
  const { week, slots, dishes } = state;
  const active = slots.filter((s) => s.active);
  const preset = active.length === 14
    ? "both"
    : active.length === 7 && active.every((s) => s.meal === "dinner")
      ? "dinner"
      : "custom";
  const [customizeSlots, setCustomizeSlots] = useState(preset === "custom");

  const unassignedDishes = dishes.filter((d) => !d.slot_id);
  const placedDishes = dishes.filter((d) => !!d.slot_id);

  async function assignDish(slotId: string, value: string) {
    if (!value) return;
    const [mode, dishId] = value.split(":");
    if (mode === "move") {
      await mutate("dish.update", { id: dishId, slot_id: slotId });
    } else if (mode === "dup") {
      await mutate("dish.duplicate", { id: dishId, slot_id: slotId });
    }
  }

  return (
    <div className="stack">
      {/* Paramétrage rapide en tête de vue */}
      <section className="card config-bar" aria-label="Paramètres de la semaine">
        <div className="row-between">
          <div className="row-wrap">
            <IconUsers size={18} />
            <strong>Personnes par défaut</strong>
          </div>
          <Stepper
            label="Personnes par défaut"
            value={week.default_people}
            onChange={(v) => mutate("week.update", { default_people: v })}
          />
        </div>

        <div className="row-between" style={{ flexWrap: "wrap" }}>
          <div className="segmented" role="radiogroup" aria-label="Créneaux actifs">
            <button
              type="button"
              role="radio"
              aria-checked={preset === "both"}
              className={preset === "both" ? "on" : ""}
              onClick={() => mutate("slots.preset", { preset: "both" })}
            >
              Midi et Soir
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={preset === "dinner"}
              className={preset === "dinner" ? "on" : ""}
              onClick={() => mutate("slots.preset", { preset: "dinner" })}
            >
              Soir uniquement
            </button>
          </div>
          <button
            type="button"
            className={customizeSlots ? "btn btn-ink btn-sm" : "btn btn-soft btn-sm"}
            aria-expanded={customizeSlots}
            onClick={() => setCustomizeSlots((v) => !v)}
          >
            <IconSliders size={15} />
            <span>Par jour</span>
          </button>
        </div>

        {customizeSlots && (
          <ul className="slot-matrix" aria-label="Activation par jour">
            {DAYS.map((d, day) => (
              <li key={d} className="slot-matrix-col">
                <span className="slot-matrix-day">{d.slice(0, 3)}</span>
                {MEAL_ORDER.map((meal) => {
                  const s = slots.find((x) => x.day === day && x.meal === meal);
                  if (!s) return null;
                  return (
                    <button
                      key={meal}
                      type="button"
                      className={s.active ? "slot-toggle on" : "slot-toggle"}
                      aria-pressed={s.active}
                      aria-label={`${d} ${MEALS[meal]}`}
                      onClick={() => mutate("slot.update", { id: s.id, active: !s.active })}
                    >
                      {meal === "lunch" ? "Midi" : "Soir"}
                    </button>
                  );
                })}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Vue hebdomadaire Lundi → Dimanche */}
      {active.length === 0 ? (
        <section className="card">
          <Empty
            icon={<IconCalendar size={22} />}
            title="Aucun créneau actif cette semaine"
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={() => mutate("slots.preset", { preset: "dinner" })}>
                Activer les soirs
              </button>
            }
          />
        </section>
      ) : (
        DAYS.map((dayLabelName, day) => {
          const daySlots = MEAL_ORDER
            .map((m) => active.find((s) => s.day === day && s.meal === m))
            .filter((s): s is Slot => Boolean(s));
          if (daySlots.length === 0) return null;

          return (
            <section key={dayLabelName} className="day-section">
              <div className="day-heading">
                <h2>{dayLabelName}</h2>
                <span>{dayLabel(week.week_start, day)}</span>
              </div>

              <div className="meal-grid">
                {daySlots.map((slot) => {
                  const hc = headcount(state, slot.id);
                  const slotDishes = dishes.filter((d) => d.slot_id === slot.id);

                  return (
                    <article key={slot.id} className="meal-card">
                      <div className="meal-head">
                        <span className="meal-tag">
                          {slot.meal === "lunch" ? <IconSun size={17} /> : <IconMoon size={16} />}
                          <span>{MEALS[slot.meal]}</span>
                        </span>

                        <div className="meal-people">
                          <span className="meal-people-label">pers.</span>
                          <Stepper
                            compact
                            accent={hc.custom}
                            label={`Convives ${dayLabelName} ${MEALS[slot.meal]}`}
                            value={hc.count}
                            onChange={(v) =>
                              mutate("slot.update", {
                                id: slot.id,
                                people: v === week.default_people ? null : v,
                              })
                            }
                          />
                        </div>
                      </div>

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
                                aria-label={`Retirer ${dishTitle(state, dish)} du créneau`}
                                onClick={() => mutate("dish.update", { id: dish.id, slot_id: null })}
                              >
                                <IconX size={16} />
                              </button>
                            </div>
                            {ings.length > 0 && (
                              <ul className="calc-list">
                                {ings.map((ing) => {
                                  const item = state.items.find((x) => x.id === ing.item_id);
                                  if (!item) return null;
                                  const qty = ing.qty_per_person * ingredientPeople(state, dish, ing.id);
                                  return (
                                    <li key={ing.id} className="calc-row">
                                      <span>{item.name}</span>
                                      <strong>{qty > 0 ? fmtAmount(qty, item.unit) : "—"}</strong>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </div>
                        );
                      })}

                      {dishes.length === 0 ? (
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
                            {unassignedDishes.length > 0 && (
                              <optgroup label="Plats créés (à placer)">
                                {unassignedDishes.map((d) => (
                                  <option key={d.id} value={`move:${d.id}`}>{dishTitle(state, d)}</option>
                                ))}
                              </optgroup>
                            )}
                            {placedDishes.length > 0 && (
                              <optgroup label="Plats déjà placés (dupliquer)">
                                {placedDishes.map((d) => (
                                  <option key={d.id} value={`dup:${d.id}`}>{dishTitle(state, d)}</option>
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
            </section>
          );
        })
      )}

      <div className="step-footer">
        <button type="button" className="btn btn-ink btn-lg btn-block" onClick={onNext}>
          <span>Voir les Courses</span>
          <IconArrowRight size={19} />
        </button>
      </div>
    </div>
  );
}
