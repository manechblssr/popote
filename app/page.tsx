"use client";
import { useEffect, useState } from "react";
import { api, deviceToken, safeGet, safeRemove, safeSet } from "@/lib/api";
import App from "@/components/App";
import Login, { type Access } from "@/components/Login";
import { PageSkeleton } from "@/components/ui";

const IN = "popote_in";

export default function Home() {
  const [access, setAccess] = useState<Access | null>(null);

  useEffect(() => {
    const tok = deviceToken();
    api<Access>("/api/auth/status", { method: "POST", body: { token: tok } }).then(({ ok, data }) => {
      if (!ok) return setAccess({ status: "offline", error: data.error });
      setAccess(data.status === "approved" && !safeGet(IN) ? { status: "unknown" } : data);
    });
  }, []);

  if (!access) {
    return (
      <main className="content" style={{ paddingTop: "32px" }}>
        <PageSkeleton />
      </main>
    );
  }
  if (access.status === "approved") {
    return <App userName={access.name ?? ""} onLogout={() => { safeRemove(IN); setAccess({ status: "unknown" }); }} />;
  }
  return <Login initial={access} onApproved={(name) => { safeSet(IN, "1"); setAccess({ status: "approved", name }); }} />;
}
