"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { visibleWeekItems } from "@/lib/compute";
import { dayLabel, type WeekState } from "@/lib/types";
import { IconCheck, IconSend } from "./Icons";

export default function Validate({ state, onValidated }: { state: WeekState; onValidated?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");

  const activeIds = new Set(state.slots.filter((s) => s.active).map((s) => s.id));
  const plannedCount = state.dishes.filter((d) => d.slot_id && activeIds.has(d.slot_id)).length;
  const toBuyCount = visibleWeekItems(state).filter((i) => i.source === "courses" && !i.checked).length;

  async function send() {
    setBusy(true);
    setDone(false);
    setErr("");
    const { ok, data } = await api<{ ok: boolean }>("/api/plan/validate", {
      method: "POST",
      body: { week: state.week.week_start },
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
    <section className="validate-card" aria-label="Validation hebdomadaire">
      <div className="row-between">
        <div>
          <h2>Semaine du {dayLabel(state.week.week_start, 0)} au {dayLabel(state.week.week_start, 6)}</h2>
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
              ? "Semaine envoyée sur Telegram"
              : "Valider la semaine et envoyer sur Telegram"}
        </span>
      </button>

      {err && <p className="field-error" style={{ color: "#FFD2C4" }} role="alert">{err}</p>}
    </section>
  );
}
