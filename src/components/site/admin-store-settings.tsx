"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { saveStoreSettings } from "@/lib/admin/store-actions";

export function StoreSettingsForm({ salesEnabled }: { salesEnabled: boolean }) {
  const [state, action, pending] = useActionState(saveStoreSettings, null);
  return (
    <form action={action} className="mt-3 flex flex-col gap-3">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="salesEnabled"
          defaultChecked={salesEnabled}
          className="size-4 accent-primary"
        />
        Aceitar pedidos e pagamentos pelo site
      </label>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Salvando…" : "Salvar"}
        </Button>
      </div>
      {state ? (
        <p
          role="status"
          className={`text-sm ${state.ok ? "text-muted-foreground" : "text-destructive"}`}
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
