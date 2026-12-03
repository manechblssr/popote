import type { Dish, Item, WeekState } from "./types";

export interface Headcount {
  count: number;      // convives retenus pour les quantités
  names: string[];    // membres qui ont coché « je mange ici »
  guests: number;     // invités ajoutés
  estimated: boolean; // utilise la valeur par défaut de la semaine
  custom: boolean;    // ajustement ponctuel sur ce repas
}

/** Nombre de convives sur un créneau : ajustement ponctuel > présences cochées > défaut de la semaine. */
export function headcount(state: WeekState, slotId: string | null): Headcount {
  const slot = state.slots.find((s) => s.id === slotId);
  if (!slot) {
    return { count: state.week.default_people, names: [], guests: 0, estimated: true, custom: false };
  }
  const names = state.attendance.filter((a) => a.slot_id === slot.id).map((a) => a.name);
  const guests = slot.guests ?? 0;

  if (slot.people != null && slot.people > 0) {
    return {
      count: slot.people,
      names,
      guests,
      estimated: false,
      custom: slot.people !== state.week.default_people,
    };
  }
  const checkedCount = names.length + guests;
  if (checkedCount > 0) {
    return {
      count: checkedCount,
      names,
      guests,
      estimated: false,
      custom: checkedCount !== state.week.default_people,
    };
  }
  return { count: state.week.default_people, names: [], guests: 0, estimated: true, custom: false };
}

export const dishPeople = (state: WeekState, dish: Dish) => headcount(state, dish.slot_id).count;

/** Nom du plat : nom saisi par l'utilisateur, sinon liste de ses ingrédients. */
export function dishTitle(state: WeekState, dish: Dish): string {
  if (dish.name && dish.name.trim()) return dish.name.trim();
  const names = state.ingredients
    .filter((i) => i.dish_id === dish.id)
    .map((i) => state.items.find((x) => x.id === i.item_id)?.name)
    .filter(Boolean);
  return names.length ? names.join(", ") : "Plat sans nom";
}

/** Qui a signalé ne pas manger cet ingrédient (parmi les convives du repas). */
export function excludedFor(state: WeekState, dish: Dish, ingredientId: string): string[] {
  const h = headcount(state, dish.slot_id);
  const eaters = new Set(state.attendance.filter((a) => a.slot_id === dish.slot_id).map((a) => a.name_key));
  return state.exclusions
    .filter((e) => e.ingredient_id === ingredientId && (h.estimated || eaters.size === 0 || eaters.has(e.name_key)))
    .map((e) => e.name);
}

/** Nombre de personnes qui mangent réellement cet ingrédient. */
export function ingredientPeople(state: WeekState, dish: Dish, ingredientId: string): number {
  return Math.max(0, dishPeople(state, dish) - excludedFor(state, dish, ingredientId).length);
}

/** Ensemble des item_id utilisés par au moins un plat placé sur un créneau actif. */
export function activeDishItemIds(state: WeekState): Set<string> {
  const activeSlotIds = new Set(state.slots.filter((s) => s.active).map((s) => s.id));
  const placedDishIds = new Set(
    state.dishes.filter((d) => d.slot_id != null && activeSlotIds.has(d.slot_id)).map((d) => d.id),
  );
  const ids = new Set<string>();
  for (const ing of state.ingredients) {
    if (placedDishIds.has(ing.dish_id)) ids.add(ing.item_id);
  }
  return ids;
}

/** Quantité totale de chaque ingrédient requise par les plats placés sur des créneaux actifs. */
export function neededByItem(state: WeekState): Map<string, number> {
  const activeSlotIds = new Set(state.slots.filter((s) => s.active).map((s) => s.id));
  const out = new Map<string, number>();
  for (const ing of state.ingredients) {
    const dish = state.dishes.find((d) => d.id === ing.dish_id);
    if (!dish || !dish.slot_id || !activeSlotIds.has(dish.slot_id)) continue;
    out.set(ing.item_id, (out.get(ing.item_id) ?? 0) + ing.qty_per_person * ingredientPeople(state, dish, ing.id));
  }
  return out;
}

/** Articles visibles dans la liste de courses / placard : ajouts manuels + ingrédients de plats placés au planning. */
export function visibleWeekItems(state: WeekState): Item[] {
  const used = activeDishItemIds(state);
  return state.items.filter((i) => i.manual || used.has(i.id));
}
