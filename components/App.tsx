"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, live } from "@/lib/api";
import { visibleWeekItems } from "@/lib/compute";
import { addDays, dayLabel, normalizeCategory, weekStartOf, type WeekState } from "@/lib/types";
import Dishes from "./Dishes";
import { IconCalendar, IconCart, IconChevronLeft, IconChevronRight, IconDish } from "./Icons";
import Planning from "./Planning";
import Shopping from "./Shopping";
import { PageSkeleton } from "./ui";

function normalize(d: Partial<WeekState> & { week: WeekState["week"] }): WeekState {
  return {
    week: d.week,
    slots: (d.slots ?? []).map((s) => ({ ...s, people: s.people ?? null, guests: s.guests ?? 0 })),
    attendance: d.attendance ?? [],
    items: (d.items ?? []).map((i) => ({
      ...i,
      manual: i.manual ?? true,
      category: normalizeCategory(i.category, i.name),
    })),
    dishes: d.dishes ?? [],
    ingredients: d.ingredients ?? [],
    recents: (d.recents ?? []).map((r) => ({
      ...r,
      qty_per_person: r.qty_per_person ?? null,
      category: normalizeCategory(r.category, r.name),
    })),
    memory: (d.memory ?? d.recents ?? []).map((r) => ({
      ...r,
      qty_per_person: r.qty_per_person ?? null,
      category: normalizeCategory(r.category, r.name),
    })),
    library: d.library ?? [],
    exclusions: d.exclusions ?? [],
    plan: d.plan ?? [],
    staples: d.staples ?? [],
    validated: d.validated ?? null,
  };
}

export type Mutate = (op: string, payload?: Record<string, unknown>) => Promise<boolean>;
type Step = "plats" | "planning" | "courses";

const STEPS: { id: Step; num: string; label: string; Icon: typeof IconDish }[] = [
  { id: "plats", num: "1", label: "Plats", Icon: IconDish },
  { id: "planning", num: "2", label: "Planning", Icon: IconCalendar },
  { id: "courses", num: "3", label: "Courses", Icon: IconCart },
];

export default function App({ userName, onLogout }: { userName: string; onLogout: () => void }) {
  const [week, setWeek] = useState(() => weekStartOf());
  const [state, setState] = useState<WeekState | null>(null);
  const [step, setStep] = useState<Step>("plats");
  const [error, setError] = useState("");
  const [online, setOnline] = useState(true);
  const weekRef = useRef(week);
  weekRef.current = week;

  const load = useCallback(async (w: string) => {
    const { ok, status, data } = await api<WeekState>(`/api/data?week=${w}`);
    if (status === 0) return setOnline(false);
    if (status === 401) return window.location.reload();
    setOnline(true);
    if (!ok || !data.week) return setError(data.error ?? "Chargement impossible.");
    if (w === weekRef.current) setState(normalize(data));
  }, []);

  useEffect(() => { setState(null); load(week); }, [week, load]);

  useEffect(() => {
    const close = live(
      (m) => { if (m.type === "change" && m.week === weekRef.current) load(weekRef.current); },
      () => load(weekRef.current),
    );
    const refresh = () => { if (document.visibilityState === "visible") load(weekRef.current); };
    document.addEventListener("visibilitychange", refresh);
    return () => { close(); document.removeEventListener("visibilitychange", refresh); };
  }, [load]);

  const mutate: Mutate = useCallback(async (op, payload = {}) => {
    setError("");
    const { ok, status, data } = await api<WeekState>("/api/data", {
      method: "POST",
      body: { week: weekRef.current, op, ...payload },
    });
    if (status === 0) { setOnline(false); setError("Hors ligne : modification non enregistrée."); return false; }
    if (status === 401) { window.location.reload(); return false; }
    setOnline(true);
    if (!ok) { setError(data.error ?? "Modification impossible."); return false; }
    if (data.week?.week_start === weekRef.current) setState(normalize(data));
    return true;
  }, []);

  function go(next: Step) {
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function logout() {
    if (confirm("Se déconnecter de cet appareil ?")) onLogout();
  }

  const current = weekStartOf();
  const weekTitle = week === current
    ? "Cette semaine"
    : week === addDays(current, 7)
      ? "Semaine prochaine"
      : week === addDays(current, -7)
        ? "Semaine dernière"
        : `Semaine du ${dayLabel(week, 0)}`;

  const counts = state
    ? {
        plats: state.dishes.length,
        planning: state.dishes.filter((d) => d.slot_id && state.slots.some((s) => s.id === d.slot_id && s.active)).length,
        courses: visibleWeekItems(state).filter((i) => i.source === "courses" && !i.checked).length,
      }
    : { plats: 0, planning: 0, courses: 0 };

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-mark" aria-hidden="true">
            Popote<span className="brand-dot" />
          </div>

          <div className="week-nav">
            <button type="button" className="icon-btn" aria-label="Semaine précédente" onClick={() => setWeek(addDays(week, -7))}>
              <IconChevronLeft size={20} />
            </button>
            <div className="week-label">
              <strong>{weekTitle}</strong>
              <span>Lun. {dayLabel(week, 0)} – Dim. {dayLabel(week, 6)}</span>
            </div>
            <button type="button" className="icon-btn" aria-label="Semaine suivante" onClick={() => setWeek(addDays(week, 7))}>
              <IconChevronRight size={20} />
            </button>
          </div>

          <button type="button" className="avatar" onClick={logout} aria-label={`${userName} — Se déconnecter`}>
            {userName.slice(0, 1).toUpperCase()}
          </button>
        </div>

        <nav className="stepbar-wrap" aria-label="Étapes de la semaine">
          <div className="stepbar">
            {STEPS.map((s) => (
              <button
                key={s.id}
                type="button"
                className={step === s.id ? "step-pill on" : "step-pill"}
                aria-current={step === s.id ? "step" : undefined}
                onClick={() => go(s.id)}
              >
                <span className="step-num">{s.num}</span>
                <span>{s.label}</span>
                {state && counts[s.id] > 0 && <span className="step-badge">{counts[s.id]}</span>}
              </button>
            ))}
          </div>
        </nav>
      </header>

      {!online && <div className="banner">Hors ligne — modifications non enregistrées.</div>}
      {error && <div className="banner banner-error" role="alert" onClick={() => setError("")}>{error}</div>}

      <main className="content">
        {!state ? (
          <PageSkeleton />
        ) : step === "plats" ? (
          <Dishes state={state} mutate={mutate} onNext={() => go("planning")} />
        ) : step === "planning" ? (
          <Planning state={state} mutate={mutate} onGoDishes={() => go("plats")} onNext={() => go("courses")} />
        ) : (
          <Shopping state={state} mutate={mutate} onValidated={() => load(weekRef.current)} />
        )}
      </main>

      <nav className="tabbar" aria-label="Navigation principale">
        {STEPS.map((s) => (
          <button
            key={s.id}
            type="button"
            className={step === s.id ? "tab on" : "tab"}
            aria-current={step === s.id ? "page" : undefined}
            onClick={() => go(s.id)}
          >
            <s.Icon size={22} />
            <span>{s.num}. {s.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
