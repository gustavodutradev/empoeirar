"use client";

import { useState, useTransition } from "react";
import { unlinkInstagramAction } from "@/lib/coupons/actions";

export function UnlinkInstagramButton() {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (message)
    return (
      <p role="status" className="mt-3 text-muted-foreground">
        {message}
      </p>
    );

  return confirming ? (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <span>Desvincular mesmo?</span>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => setMessage((await unlinkInstagramAction()).message))
        }
        className="min-h-10 rounded-md border border-destructive px-3 text-destructive hover:bg-destructive/10"
      >
        {pending ? "Desvinculando…" : "Sim, desvincular"}
      </button>
      <button type="button" onClick={() => setConfirming(false)} className="min-h-10 px-3">
        Cancelar
      </button>
    </div>
  ) : (
    <button
      type="button"
      onClick={() => setConfirming(true)}
      className="mt-3 min-h-10 rounded-md border px-3 hover:bg-accent"
    >
      Desvincular Instagram
    </button>
  );
}
