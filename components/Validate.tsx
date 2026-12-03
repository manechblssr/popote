"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { visibleWeekItems } from "@/lib/compute";
import { dayLabel, type WeekState } from "@/lib/types";
import { IconCheck, IconSend } from "./Icons";

export default function Validate({
  state,
  horizon,
  onValidated,
}: {
  state: WeekState;
  horizon: WeekState[];
  onValidated?: () => void;
}) {
  const [scope, setScope] = useState<"one" | "all">("all");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");

  const targets = scope === "all" && horizon.length === 3 ? horizon : [state];
  const plannedCount = targets.reduce((acc, w) => {
    const activeIds = new Set(w.slots.filter((s) => s.active).map((s) => s.id));
    return acc + w.dishes.filter((d) => d.slot_id && activeIds.has(d.slot_id)).length;
  }, 0);
  const toBuyCount = targets.reduce(
    (acc, w) => acc + visibleWeekItems(w).filter((i) => i.source === "courses" && !i.checked).length,
    0,
  );

  const firstWeek = targets[0].week.week_start;
  const lastWeek = targets[targets.length - 1].week.week_start;

  async function send() {
    setBusy(true);
    setDone(false);
    setErr("");
    const { ok, data } = await api<{ ok: boolean }>("/api/plan/validate", {
      method: "POST",
      body: { week: firstWeek, scope },
    });
    setBusy(false);
    if (ok) {
      setDone(true);
      onValidated?.();
      setTimeout(() => setDone(false), 4000);
    } else {
      setErr(data.error ?? "Envoi impossible, réessayez.");
    }
  }

  return (
    <section className="validate-card" aria-label="Validation Telegram">
      <div className="row-between" style={{ flexWrap: "wrap" }}>
        <div>
          <h2>
            {scope === "all"
              ? `3 semaines · Ven. ${dayLabel(firstWeek, 0)} au Jeu. ${dayLabel(lastWeek, 6)}`
              : `Semaine · Ven. ${dayLabel(firstWeek, 0)} au Jeu. ${dayLabel(firstWeek, 6)}`}
          </h2>
          <p className="muted">
            {plannedCount} plat{plannedCount > 1 ? "s" : ""} · {toBuyCount} article{toBuyCount > 1 ? "s" : ""} à acheter
          </p>
        </div>
        {state.validated && (
          <span className="validate-status">
            <IconCheck size={16} />
            Validée par {state.validated.by}
          </span>
        )}
      </div>

      {horizon.length === 3 && (
        <div className="segmented" style={{ background: "rgba(255,255,255,0.12)" }} role="radiogroup" aria-label="Portée de l'envoi">
          <button
            type="button"
            role="radio"
            aria-checked={scope === "all"}
            className={scope === "all" ? "on" : ""}
            style={scope === "all" ? undefined : { color: "rgba(255,255,255,0.8)" }}
            onClick={() => setScope("all")}
          >
            Les 3 semaines
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={scope === "one"}
            className={scope === "one" ? "on" : ""}
            style={scope === "one" ? undefined : { color: "rgba(255,255,255,0.8)" }}
            onClick={() => setScope("one")}
          >
            Cette semaine
          </button>
        </div>
      )}

      <button
        type="button"
        className={done ? "btn btn-ok btn-lg btn-block" : "btn btn-primary btn-lg btn-block"}
        onClick={send}
        disabled={busy}
      >
        {done ? <IconCheck size={19} /> : <IconSend size={18} />}
        <span>
          {busy
            ? "Envoi sur Telegram…"
            : done
              ? "Envoyé sur Telegram"
              : scope === "all"
                ? "Valider les 3 semaines et envoyer sur Telegram"
                : "Valider la semaine et envoyer sur Telegram"}
        </span>
      </button>

      {err && <p className="field-error" style={{ color: "#FFD2C4" }} role="alert">{err}</p>}
    </section>
  );
}
