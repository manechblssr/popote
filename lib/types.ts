export type Meal = "lunch" | "dinner";
export type Source = "courses" | "placard";

export interface Week {
  id: string;
  week_start: string;
  default_people: number;
  configured: boolean;
}
export interface Slot {
  id: string;
  week_id: string;
  day: number;
  meal: Meal;
  active: boolean;
  people: number | null;
  guests: number;
}
export interface Attendance {
  slot_id: string;
  name_key: string;
  name: string;
}
export interface Item {
  id: string;
  week_id: string;
  name: string;
  source: Source;
  quantity: number | null;
  unit: string;
  per_person: boolean;
  checked: boolean;
  manual: boolean;
  created_at: string;
  category: Category;
}
export interface Dish {
  id: string;
  week_id: string;
  name: string;
  slot_id: string | null;
  created_at: string;
}
export interface DishIngredient {
  id: string;
  dish_id: string;
  item_id: string;
  qty_per_person: number;
}
export interface IngredientMemory {
  name_key: string;
  name: string;
  source: Source;
  unit: string;
  quantity: number | null;
  qty_per_person: number | null;
  per_person: boolean;
  last_week: string;
  uses: number;
  category: Category;
}
export type Recent = IngredientMemory;

/** Ingrédient d'un plat à composer ou d'un plat déjà fait (quantité par personne). */
export interface DraftIngredient {
  name: string;
  qty_per_person: number;
  unit: string;
  source: Source;
  category: Category;
  save_default?: boolean;
}
/** Quelqu'un qui mange au repas mais pas cet ingrédient du plat. */
export interface Exclusion {
  ingredient_id: string;
  name_key: string;
  name: string;
}
export interface PlanSlot {
  id: string;
  day: number;
  meal: Meal;
  active: boolean;
  taken: string[];
}
export interface PlanWeek {
  week_start: string;
  slots: PlanSlot[];
}

/* ---------- Ingrédients de base, classés par thème ---------- */
export type Theme = "proteine" | "feculent" | "legume" | "sauce" | "epice";
export const THEMES: { id: Theme; label: string }[] = [
  { id: "proteine", label: "Protéines" },
  { id: "feculent", label: "Féculents" },
  { id: "legume", label: "Légumes" },
  { id: "sauce", label: "Sauces & Bases" },
  { id: "epice", label: "Épices & Aromates" },
];
export const isTheme = (v: unknown): v is Theme => THEMES.some((t) => t.id === v);
export interface Staple {
  name_key: string;
  name: string;
  theme: Theme;
  unit: string;
  qty_per_person: number;
}

/** Liste de départ (quantités de référence pour 1 personne). */
export const DEFAULT_STAPLES: [string, Theme, number, string][] = [
  ["Blanc de poulet", "proteine", 150, "g"],
  ["Cordon bleu", "proteine", 1, "pièce"],
  ["Steak haché", "proteine", 1, "pièce"],
  ["Bœuf haché", "proteine", 120, "g"],
  ["Saumon", "proteine", 150, "g"],
  ["Œufs", "proteine", 2, "pièce"],
  ["Lentilles", "proteine", 80, "g"],
  ["Haricots rouges", "proteine", 80, "g"],
  ["Pâtes", "feculent", 100, "g"],
  ["Riz", "feculent", 75, "g"],
  ["Quinoa", "feculent", 70, "g"],
  ["Boulgour", "feculent", 70, "g"],
  ["Pommes de terre", "feculent", 200, "g"],
  ["Pain burger", "feculent", 1, "pièce"],
  ["Oignons", "legume", 0.5, "pièce"],
  ["Carottes", "legume", 1, "pièce"],
  ["Tomates", "legume", 1, "pièce"],
  ["Courgettes", "legume", 1, "pièce"],
  ["Petits pois", "legume", 80, "g"],
  ["Ratatouille", "legume", 150, "g"],
  ["Haricots verts", "legume", 120, "g"],
  ["Brocolis", "legume", 150, "g"],
  ["Épinards", "legume", 120, "g"],
  ["Crème fraîche", "sauce", 2, "c. à s."],
  ["Crème moutarde", "sauce", 2, "c. à s."],
  ["Sauce tomate", "sauce", 80, "g"],
  ["Pesto", "sauce", 1, "c. à s."],
  ["Bouillon de légumes", "sauce", 0.5, "cube"],
  ["Huile d'olive", "sauce", 1, "c. à s."],
  ["Ail", "epice", 1, "gousse"],
  ["Curry", "epice", 1, "c. à c."],
  ["Curcuma", "epice", 0.5, "c. à c."],
  ["Cumin", "epice", 0.5, "c. à c."],
  ["Coriandre", "epice", 1, "c. à c."],
  ["Paprika", "epice", 0.5, "c. à c."],
];

/** Plat d'une semaine enregistrée, réutilisable ou duplicable. */
export interface LibraryDish {
  id: string;
  day: number | null;
  meal: Meal | null;
  name: string;
  ingredients: DraftIngredient[];
}
export interface LibraryWeek {
  week_start: string;
  dishes: LibraryDish[];
}

export interface WeekState {
  week: Week;
  slots: Slot[];
  attendance: Attendance[];
  items: Item[];
  dishes: Dish[];
  ingredients: DishIngredient[];
  recents: IngredientMemory[];
  memory: IngredientMemory[];
  library: LibraryWeek[];
  exclusions: Exclusion[];
  plan: PlanWeek[];
  staples: Staple[];
  validated: { by: string; at: string } | null;
}

/* ---------- Rayons / catégories des courses ---------- */
export type Category =
  | "fruits_legumes"
  | "viandes_poissons"
  | "frais"
  | "epicerie"
  | "boulangerie"
  | "surgeles"
  | "autre";

export const CATEGORIES: { id: Category; label: string; tgIcon: string }[] = [
  { id: "fruits_legumes", label: "Fruits & Légumes", tgIcon: "🥕" },
  { id: "viandes_poissons", label: "Viandes & Poissons", tgIcon: "🥩" },
  { id: "frais", label: "Frais", tgIcon: "🧀" },
  { id: "epicerie", label: "Épicerie", tgIcon: "🫙" },
  { id: "boulangerie", label: "Boulangerie", tgIcon: "🥖" },
  { id: "surgeles", label: "Surgelés", tgIcon: "❄️" },
  { id: "autre", label: "Autre", tgIcon: "📦" },
];

export const isCategory = (v: unknown): v is Category => CATEGORIES.some((c) => c.id === v);

/** Normalise une catégorie existante (y compris les anciens identifiants en base). */
export function normalizeCategory(v: unknown, fallbackName?: string): Category {
  if (isCategory(v)) return v;
  if (v === "viande" || v === "volaille" || v === "poisson") return "viandes_poissons";
  if (v === "fromage") return "frais";
  if (fallbackName) return guessCategory(fallbackName);
  return "autre";
}

const KEYWORDS: [Category, string[]][] = [
  ["surgeles", ["surgele", "surgelé", "glace", "sorbet", "frite", "nugget", "poelee", "poêlée", "petits pois surgeles"]],
  ["viandes_poissons", [
    "poulet", "dinde", "canard", "volaille", "jambon", "blanc de", "cordon bleu", "pintade", "lardon", "bacon",
    "boeuf", "bœuf", "steak", "veau", "agneau", "porc", "viande", "hache", "haché", "saucisse", "merguez", "chipolata",
    "cote", "côte", "roti", "rôti", "bavette", "entrecote", "entrecôte", "boulette", "chorizo", "filet mignon", "escalope",
    "poisson", "saumon", "thon", "cabillaud", "colin", "merlu", "lieu", "truite", "sardine", "maquereau", "crevette",
    "moule", "calamar", "encornet", "surimi", "dorade", "bar ", "sole", "hareng", "anchois", "fruits de mer",
    "saint-jacques", "crabe", "homard", "langoustine", "poulpe",
  ]],
  ["frais", [
    "fromage", "emmental", "gruyere", "gruyère", "comte", "comté", "mozzarella", "parmesan", "chevre", "chèvre",
    "camembert", "brie", "raclette", "feta", "ricotta", "mascarpone", "cheddar", "roquefort", "reblochon", "beaufort", "tomme",
    "lait", "beurre", "creme", "crème", "yaourt", "yogourt", "fromage blanc", "oeuf", "œuf", "tofu", "houmous",
    "pate feuilletee", "pâte feuilletée", "pate brisee", "pâte brisée", "pate a pizza", "pâte à pizza", "gnocchi", "ravioli",
  ]],
  ["boulangerie", [
    "pain", "baguette", "brioche", "croissant", "viennoiserie", "burger", "bun", "tortilla", "wrap", "pita", "focaccia", "biscotte",
  ]],
  ["fruits_legumes", [
    "tomate", "salade", "carotte", "oignon", "ail", "echalote", "échalote", "pomme", "poire", "banane", "orange", "citron",
    "fraise", "framboise", "raisin", "kiwi", "melon", "pasteque", "pastèque", "courgette", "aubergine", "poivron", "concombre",
    "brocoli", "chou", "epinard", "épinard", "haricot vert", "petit pois", "champignon", "poireau", "navet", "patate",
    "pomme de terre", "avocat", "mangue", "ananas", "herbe", "basilic", "persil", "coriandre", "ciboulette", "menthe", "thym",
    "radis", "betterave", "celeri", "céleri", "potiron", "courge", "butternut", "endive", "fenouil", "artichaut", "asperge",
    "legume", "légume", "fruit", "mache", "mâche", "roquette", "gingembre", "clementine", "clémentine", "peche", "pêche",
    "abricot", "cerise", "prune",
  ]],
  ["epicerie", [
    "pates", "pâtes", "spaghetti", "tagliatelle", "penne", "riz", "quinoa", "boulgour", "semoule", "couscous", "farine",
    "sucre", "sel", "poivre", "huile", "vinaigre", "moutarde", "sauce", "pesto", "ketchup", "mayonnaise", "soja",
    "lentille", "pois chiche", "haricot rouge", "conserve", "ratatouille", "bouillon", "cube", "curry", "curcuma",
    "cumin", "paprika", "epice", "épice", "chocolat", "cafe", "café", "the", "thé", "miel", "confiture", "cereale", "céréale",
    "biscuit", "gateau", "gâteau", "noix", "amande", "olive", "mais", "maïs",
  ]],
];

/** Catégorie devinée d'après le nom ; renvoie « autre » si inconnue. */
export function guessCategory(name: string): Category {
  const n = ` ${name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")} `;
  for (const [cat, words] of KEYWORDS) {
    if (words.some((w) => n.includes(" " + w.normalize("NFD").replace(/[\u0300-\u036f]/g, "")))) return cat;
  }
  return "autre";
}

/** Semaine Popote : du vendredi soir au jeudi. */
export const DAYS = ["Vendredi", "Samedi", "Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi"];
export const MEALS: Record<Meal, string> = { lunch: "Midi", dinner: "Soir" };
export const UNITS = [
  "", "g", "kg", "ml", "cl", "L", "pièce", "tranche", "c. à s.", "c. à c.", "pincée", "gousse", "cube", "boîte", "paquet", "botte",
];

/** Vendredi (YYYY-MM-DD) qui ouvre la semaine Popote contenant `d`, en heure locale. */
export function weekStartOf(d: Date = new Date()): string {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 2) % 7));
  return isoDate(x);
}

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return isoDate(new Date(y, m - 1, d + n));
}

function parseIso(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number);
  const x = new Date(y, m - 1, d);
  return x.getDate() === d ? x : null;
}

/** Vérifie que la date est bien un vendredi (début de semaine Popote). */
export function isWeekStart(iso: string): boolean {
  return parseIso(iso)?.getDay() === 5;
}

/** Jour de la semaine réel (0 = dimanche) du jour `day` d'une semaine commençant à `weekStart`. */
export function weekdayOf(weekStart: string, day: number): number {
  return ((parseIso(weekStart)?.getDay() ?? 5) + day) % 7;
}

export function dayName(weekStart: string, day: number): string {
  return ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"][weekdayOf(weekStart, day)];
}

export function dayLabel(weekStart: string, day: number): string {
  const [y, m, d] = addDays(weekStart, day).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

/** Arrondi lisible : 0,25 · 1,5 · 120 · 1 250 */
export function fmtQty(q: number): string {
  const r = q >= 100 ? Math.round(q) : q >= 10 ? Math.round(q * 10) / 10 : Math.round(q * 100) / 100;
  return r.toLocaleString("fr-FR");
}

export function fmtAmount(q: number | null, unit: string): string {
  if (q == null || q === 0) return "";
  return unit ? `${fmtQty(q)} ${unit}` : fmtQty(q);
}

export const nameKey = (s: string) =>
  s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");

/** Clé canonique d'un aliment pour fusionner les doublons (accents, œ/oe, apostrophes, singulier/pluriel). */
export function foodKey(s: string): string {
  const norm = s
    .trim()
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/[’'`]/g, "'")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
  return norm
    .split(" ")
    .map((w) => {
      if (w.length <= 3) return w;
      if (/(?:eaux|aux|oux)$/.test(w)) return w.slice(0, -1);
      if (w.endsWith("s") && !/(?:is|us|os|as)$/.test(w)) return w.slice(0, -1);
      return w;
    })
    .join(" ");
}
