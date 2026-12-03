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

export type Mutate = (op: string, payload?: Record<string, unknown>, targetWeek?: string) => Promise<boolean>;
type Step = "plats" | "planning" | "courses";

const STEPS: { id: Step; num: string; label: string; Icon: typeof IconDish }[] = [
  { id: "plats", num: "1", label: "Plats", Icon: IconDish },
  { id: "planning", num: "2", label: "Planning (3 sem.)", Icon: IconCalendar },
  { id: "courses", num: "3", label: "Courses", Icon: IconCart },
];

export default function App({ userName, onLogout }: { userName: string; onLogout: () => void }) {
  const [baseWeek, setBaseWeek] = useState(() => weekStartOf());
  const [weekIdx, setWeekIdx] = useState<0 | 1 | 2>(0);
  const [horizon, setHorizon] = useState<WeekState[] | null>(null);
  const [step, setStep] = useState<Step>("plats");
  const [error, setError] = useState("");
  const [online, setOnline] = useState(true);

  const baseWeekRef = useRef(baseWeek);
  baseWeekRef.current = baseWeek;
  const activeWeekRef = useRef(addDays(baseWeek, weekIdx * 7));
  activeWeekRef.current = addDays(baseWeek, weekIdx * 7);

  const loadHorizon = useCallback(async (base: string) => {
    const { ok, status, data } = await api<{ weeks?: WeekState[] }>(`/api/horizon?week=${base}`);
    if (status === 0) return setOnline(false);
    if (status === 401) return window.location.reload();
    setOnline(true);
    if (!ok || !Array.isArray(data.weeks) || data.weeks.length === 0) {
      return setError(data.error ?? "Chargement impossible.");
    }
    if (base === baseWeekRef.current) setHorizon(data.weeks.map(normalize));
  }, []);

  const reloadSingleWeek = useCallback(async (w: string) => {
    const { ok, status, data } = await api<WeekState>(`/api/data?week=${w}`);
    if (status === 0) return setOnline(false);
    if (status === 401) return window.location.reload();
    setOnline(true);
    if (!ok || !data.week) return;
    const norm = normalize(data);
    setHorizon((prev) => (prev ? prev.map((x) => (x.week.week_start === w ? norm : x)) : prev));
  }, []);

  useEffect(() => { setHorizon(null); loadHorizon(baseWeek); }, [baseWeek, loadHorizon]);

  useEffect(() => {
    const close = live(
      (m) => {
        if (m.type === "change") {
          const validWeeks = [0, 7, 14].map((n) => addDays(baseWeekRef.current, n));
          if (validWeeks.includes(m.week)) reloadSingleWeek(m.week);
        }
      },
      () => loadHorizon(baseWeekRef.current),
    );
    const refresh = () => { if (document.visibilityState === "visible") loadHorizon(baseWeekRef.current); };
    document.addEventListener("visibilitychange", refresh);
    return () => { close(); document.removeEventListener("visibilitychange", refresh); };
  }, [loadHorizon, reloadSingleWeek]);

  const mutate: Mutate = useCallback(async (op, payload = {}, targetWeek) => {
    setError("");
    const w = targetWeek ?? activeWeekRef.current;
    const { ok, status, data } = await api<WeekState>("/api/data", {
      method: "POST",
      body: { week: w, op, ...payload },
    });
    if (status === 0) { setOnline(false); setError("Hors ligne : modification non enregistrée."); return false; }
    if (status === 401) { window.location.reload(); return false; }
    setOnline(true);
    if (!ok) { setError(data.error ?? "Modification impossible."); return false; }
    if (data.week) {
      const norm = normalize(data);
      setHorizon((prev) => (prev ? prev.map((x) => (x.week.week_start === norm.week.week_start ? norm : x)) : prev));
    }
    return true;
  }, []);

  function go(next: Step) {
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function logout() {
    if (confirm("Se déconnecter de cet appareil ?")) onLogout();
  }

  const activeState = horizon?.[weekIdx] ?? null;
  const horizonEnd = addDays(baseWeek, 20); // Vendredi S1 → Jeudi S3

  const counts = horizon
    ? {
        plats: horizon.reduce((n, w) => n + w.dishes.length, 0),
        planning: horizon.reduce(
          (n, w) => n + w.dishes.filter((d) => d.slot_id && w.slots.some((s) => s.id === d.slot_id && s.active)).length,
          0,
        ),
        courses: activeState ? visibleWeekItems(activeState).filter((i) => i.source === "courses" && !i.checked).length : 0,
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
            <button type="button" className="icon-btn" aria-label="Décaler d'une semaine en arrière" onClick={() => setBaseWeek(addDays(baseWeek, -7))}>
              <IconChevronLeft size={20} />
            </button>
            <div className="week-label">
              <strong>3 semaines</strong>
              <span>Ven. {dayLabel(baseWeek, 0)} soir – Jeu. {dayLabel(horizonEnd, 0)}</span>
            </div>
            <button type="button" className="icon-btn" aria-label="Décaler d'une semaine en avant" onClick={() => setBaseWeek(addDays(baseWeek, 7))}>
              <IconChevronRight size={20} />
            </button>
          </div>

          <button type="button" className="avatar" onClick={logout} aria-label={`${userName} — Se déconnecter`}>
            {userName.slice(0, 1).toUpperCase()}
          </button>
        </div>

        <nav className="stepbar-wrap" aria-label="Étapes">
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
                <span>{s.id === "planning" ? "Planning" : s.label}</span>
                {horizon && counts[s.id] > 0 && <span className="step-badge">{counts[s.id]}</span>}
              </button>
            ))}
          </div>
        </nav>
      </header>

      {!online && <div className="banner">Hors ligne — modifications non enregistrées.</div>}
      {error && <div className="banner banner-error" role="alert" onClick={() => setError("")}>{error}</div>}

      <main className="content">
        {!horizon || !activeState ? (
          <PageSkeleton />
        ) : step === "plats" ? (
          <Dishes
            state={activeState}
            horizon={horizon}
            weekIdx={weekIdx}
            onSelectWeek={setWeekIdx}
            mutate={mutate}
            onNext={() => go("planning")}
          />
        ) : step === "planning" ? (
          <Planning
            horizon={horizon}
            mutate={mutate}
            me={userName}
            onGoDishes={() => go("plats")}
            onNext={() => go("courses")}
          />
        ) : (
          <Shopping
            state={activeState}
            horizon={horizon}
            weekIdx={weekIdx}
            onSelectWeek={setWeekIdx}
            mutate={mutate}
            onValidated={() => loadHorizon(baseWeekRef.current)}
          />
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
            <span>{s.num}. {s.id === "planning" ? "Planning" : s.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
