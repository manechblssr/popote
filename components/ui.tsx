"use client";
import { useEffect, useRef, useState } from "react";
import { IconMinus, IconPlus } from "./Icons";

/** Compteur +/− avec mise à jour immédiate et enregistrement groupé (300 ms). */
export function Stepper({
  value,
  onChange,
  min = 1,
  max = 50,
  label,
  compact = false,
  accent = false,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  label: string;
  compact?: boolean;
  accent?: boolean;
}) {
  const [local, setLocal] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { if (!timer.current) setLocal(value); }, [value]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  function step(d: number) {
    const v = Math.min(max, Math.max(min, local + d));
    setLocal(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      if (v !== value) onChange(v);
    }, 300);
  }

  return (
    <div
      className={`stepper${compact ? " compact" : ""}${accent ? " accent" : ""}`}
      role="group"
      aria-label={label}
    >
      <button type="button" aria-label={`Diminuer ${label}`} disabled={local <= min} onClick={() => step(-1)}>
        <IconMinus size={15} />
      </button>
      <output aria-live="polite">{local}</output>
      <button type="button" aria-label={`Augmenter ${label}`} disabled={local >= max} onClick={() => step(1)}>
        <IconPlus size={15} />
      </button>
    </div>
  );
}

export function Empty({
  icon,
  title,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty-state" role="status">
      {icon && <div className="empty-icon">{icon}</div>}
      <p className="empty-title">{title}</p>
      {action}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="stack" role="status" aria-busy="true" aria-label="Chargement">
      <div className="skeleton-card">
        <div className="skeleton-line w-40" />
        <div className="skeleton-line w-100 h-lg" />
        <div className="skeleton-line w-70" />
      </div>
      <div className="skeleton-card">
        <div className="skeleton-line w-50" />
        <div className="skeleton-line w-100" />
        <div className="skeleton-line w-85" />
      </div>
    </div>
  );
}
