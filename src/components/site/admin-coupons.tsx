"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  type ActionState,
  inactivateCouponAction,
  registerPostAction,
  saveCouponConfigAction,
} from "@/lib/admin/coupon-actions";
import { formatPercentBp } from "@/lib/coupons/format";

const FIELD =
  "h-10 w-24 rounded-md border bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

function Feedback({ state }: { state: ActionState }) {
  if (!state) return null;
  return (
    <p
      role="status"
      className={`text-sm ${state.ok ? "text-muted-foreground" : "text-destructive"}`}
    >
      {state.message}
    </p>
  );
}

const pct = (bp: number) => formatPercentBp(bp).replace("%", "");

function NumberField({
  label,
  name,
  value,
  suffix,
}: {
  label: string;
  name: string;
  value: string;
  suffix: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <span className="flex items-center gap-1 text-sm text-foreground">
        <input name={name} defaultValue={value} inputMode="decimal" required className={FIELD} />
        {suffix}
      </span>
    </label>
  );
}

export function CouponConfigForm({
  maxTotalBp,
  fp,
  post,
}: {
  maxTotalBp: number;
  fp: { active: boolean; bp: number };
  post: { active: boolean; stepBp: number; maxBp: number; claimDays: number; validDays: number };
}) {
  const [state, action, pending] = useActionState(saveCouponConfigAction, null);
  return (
    <form action={action} className="mt-4 flex flex-col gap-5 rounded-xl border p-4">
      <NumberField
        label="Teto geral (soma dos descontos)"
        name="maxTotal"
        value={pct(maxTotalBp)}
        suffix="%"
      />

      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-medium">Primeira compra (automático, por CPF)</legend>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="fpActive"
            defaultChecked={fp.active}
            className="size-4 accent-primary"
          />
          Ativa
        </label>
        <NumberField label="Desconto" name="fpPercent" value={pct(fp.bp)} suffix="%" />
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-medium">Postagem no Instagram</legend>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="postActive"
            defaultChecked={post.active}
            className="size-4 accent-primary"
          />
          Ativa
        </label>
        <div className="flex flex-wrap gap-4">
          <NumberField label="Por postagem" name="postStep" value={pct(post.stepBp)} suffix="%" />
          <NumberField label="Teto da postagem" name="postMax" value={pct(post.maxBp)} suffix="%" />
          <NumberField
            label="Prazo para ativar"
            name="claimDays"
            value={String(post.claimDays)}
            suffix="dias"
          />
          <NumberField
            label="Validade após ativar"
            name="validDays"
            value={String(post.validDays)}
            suffix="dias"
          />
        </div>
      </fieldset>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending} className="min-h-10">
          {pending ? "Salvando…" : "Salvar configuração"}
        </Button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function RegisterPostForm() {
  const [state, action, pending] = useActionState(registerPostAction, null);
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-3 flex flex-col gap-3">
      <form
        action={action}
        className="flex flex-wrap items-end gap-3"
        onSubmit={() => setCopied(false)}
      >
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          @ de quem postou
          <input
            name="username"
            placeholder="@perfil"
            required
            maxLength={31}
            autoComplete="off"
            className={`${FIELD} w-56`}
          />
        </label>
        <Button type="submit" disabled={pending} className="min-h-10">
          {pending ? "Registrando…" : "Registrar postagem"}
        </Button>
      </form>
      {state ? (
        <div className="flex flex-col gap-2">
          <p role="status" className={`text-sm ${state.ok ? "" : "text-destructive"}`}>
            {state.message}
          </p>
          {state.ok && state.dm ? (
            <div className="rounded-md border bg-secondary/30 p-3 text-sm">
              <p className="whitespace-pre-wrap wrap-break-word">{state.dm}</p>
              <button
                type="button"
                className="mt-2 text-primary hover:underline"
                onClick={async () => {
                  await navigator.clipboard.writeText(state.dm ?? "");
                  setCopied(true);
                }}
              >
                {copied ? "Copiado!" : "Copiar mensagem"}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function InactivateCouponForm({ couponId }: { couponId: string }) {
  const [state, action, pending] = useActionState(inactivateCouponAction, null);
  return (
    <form action={action} className="mt-3 flex flex-wrap items-center gap-2">
      <input type="hidden" name="couponId" value={couponId} />
      <input
        name="reason"
        placeholder="Motivo"
        required
        minLength={3}
        maxLength={200}
        className={`${FIELD} w-56`}
      />
      <button
        type="submit"
        disabled={pending}
        className="min-h-10 rounded-md border border-destructive px-3 text-sm text-destructive hover:bg-destructive/10"
      >
        {pending ? "Inativando…" : "Inativar"}
      </button>
      <Feedback state={state} />
    </form>
  );
}
