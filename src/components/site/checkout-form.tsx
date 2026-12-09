"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCart, useHasHydrated } from "@/lib/cart/store";
import { createOrder } from "@/lib/checkout/actions";
import { checkoutFormSchema } from "@/lib/checkout/schema";
import { type DiscountPreview, estimateDiscount } from "@/lib/coupons/discount";
import { DISCOUNT_LABEL, formatPercentBp } from "@/lib/coupons/format";
import { formatBRL } from "@/lib/format";
import { cartTotals, PAYMENT_METHOD_LABEL, type PaymentMethod, priceFor } from "@/lib/pricing";
import { getFreightOptions } from "@/lib/shipping/actions";
import { PRODUCTION_DAYS, READY_STOCK_NOTE, totalDeadlineLabel } from "@/lib/shipping/deadline";

type Prefill = { full_name: string; phone: string; cpf: string; email: string };

// Espelha FreightOption do servidor (tipo local para não importar módulo server-only).
type FreightOption = {
  id: number;
  name: string;
  company: string;
  priceCents: number;
  deliveryDays: number;
  tag?: string;
};

type FieldName =
  | "full_name"
  | "cpf"
  | "phone"
  | "email"
  | "cep"
  | "street"
  | "number"
  | "complement"
  | "district"
  | "city"
  | "state";

const EMPTY: Record<FieldName, string> = {
  full_name: "",
  cpf: "",
  phone: "",
  email: "",
  cep: "",
  street: "",
  number: "",
  complement: "",
  district: "",
  city: "",
  state: "",
};

export function CheckoutForm({
  prefill,
  discountPreview = null,
}: {
  prefill: Prefill;
  discountPreview?: DiscountPreview | null;
}) {
  const router = useRouter();
  const hydrated = useHasHydrated();
  const items = useCart((s) => s.items);
  const totals = cartTotals(items);
  const clear = useCart((s) => s.clear);

  const [form, setForm] = useState<Record<FieldName, string>>({
    ...EMPTY,
    full_name: prefill.full_name,
    phone: prefill.phone,
    cpf: prefill.cpf,
    email: prefill.email,
  });
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [cepLoading, setCepLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  // Sem padrão de propósito: o preço muda com a forma, então o cliente escolhe.
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);

  const [freight, setFreight] = useState<FreightOption[]>([]);
  const [freightId, setFreightId] = useState<number | null>(null);
  const [freightLoading, setFreightLoading] = useState(false);
  const [freightMsg, setFreightMsg] = useState<string | null>(null);

  const selectedFreight = freight.find((f) => f.id === freightId) ?? null;
  const freightCents = selectedFreight?.priceCents ?? 0;
  const subtotal = paymentMethod === "card" ? totals.cardCents : totals.pixCents;
  const discountLines = estimateDiscount(subtotal, discountPreview);
  const discountCents = discountLines.reduce((sum, l) => sum + l.cents, 0);
  const total = subtotal - discountCents + freightCents;

  function set(field: FieldName, value: string) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function fetchFreight(cep: string) {
    if (cep.length !== 8 || items.length === 0) return;
    setFreightLoading(true);
    setFreightMsg(null);
    setFreight([]);
    setFreightId(null);
    const res = await getFreightOptions({
      toCep: cep,
      items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
    });
    setFreightLoading(false);
    if (res.ok) {
      setFreight(res.options);
    } else if (!res.unconfigured) {
      // "unconfigured" = ME sem token: silencia e mantém "frete a calcular".
      setFreightMsg(res.error);
    }
  }

  async function lookupCep() {
    const cep = form.cep.replace(/\D/g, "");
    if (cep.length !== 8) return;
    setCepLoading(true);
    try {
      const res = await fetch(`/api/cep/${cep}`);
      if (res.ok) {
        const data = (await res.json()) as {
          street?: string;
          district?: string;
          city?: string;
          state?: string;
        };
        setForm((f) => ({
          ...f,
          street: data.street || f.street,
          district: data.district || f.district,
          city: data.city || f.city,
          state: data.state || f.state,
        }));
      }
    } catch {
      // Silencioso: se a busca falhar, o cliente preenche a mão.
    } finally {
      setCepLoading(false);
    }
    await fetchFreight(cep);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setGeneralError(null);
    setErrors({});

    const result = checkoutFormSchema.safeParse(form);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      const mapped: Partial<Record<FieldName, string>> = {};
      for (const [key, msgs] of Object.entries(fieldErrors)) {
        if (msgs && msgs.length > 0) mapped[key as FieldName] = msgs[0];
      }
      setErrors(mapped);
      return;
    }

    // Se há opções de frete, exige escolha antes de finalizar.
    if (freight.length > 0 && freightId == null) {
      setGeneralError("Escolha uma opção de frete.");
      return;
    }
    if (!paymentMethod) {
      setGeneralError("Escolha a forma de pagamento: Pix ou cartão.");
      return;
    }
    if (!acceptedTerms) {
      setGeneralError("Para continuar, aceite os termos de uso e a política de trocas.");
      return;
    }

    const v = result.data;
    setSubmitting(true);
    const res = await createOrder({
      customer: { full_name: v.full_name, cpf: v.cpf, phone: v.phone, email: v.email },
      address: {
        cep: v.cep,
        street: v.street,
        number: v.number,
        complement: v.complement,
        district: v.district,
        city: v.city,
        state: v.state,
      },
      items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
      shippingServiceId: freightId ?? undefined,
      paymentMethod,
      acceptedTerms,
    });
    setSubmitting(false);

    if (!res.ok) {
      setGeneralError(res.error);
      return;
    }

    clear();
    router.push(`/pedido/${res.orderId}`);
  }

  if (!hydrated) {
    return <div className="min-h-40" aria-hidden />;
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <p className="text-lg text-muted-foreground">Seu carrinho está vazio.</p>
        <Button asChild size="lg">
          <Link href="/produtos">Ver os produtos</Link>
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-8 lg:flex-row lg:items-start"
      noValidate
    >
      <div className="flex flex-1 flex-col gap-8">
        <section className="flex flex-col gap-4">
          <h2 className="font-display text-xl text-primary">Seus dados</h2>

          <Field label="Nome completo" error={errors.full_name}>
            <Input
              value={form.full_name}
              onChange={(e) => set("full_name", e.target.value)}
              autoComplete="name"
              aria-invalid={errors.full_name ? true : undefined}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="CPF" error={errors.cpf}>
              <Input
                value={form.cpf}
                onChange={(e) => set("cpf", e.target.value)}
                inputMode="numeric"
                placeholder="000.000.000-00"
                aria-invalid={errors.cpf ? true : undefined}
              />
            </Field>
            <Field label="Telefone" error={errors.phone}>
              <Input
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
                inputMode="tel"
                autoComplete="tel"
                placeholder="(31) 90000-0000"
                aria-invalid={errors.phone ? true : undefined}
              />
            </Field>
          </div>

          <Field label="E-mail" error={errors.email}>
            <Input value={form.email} readOnly disabled autoComplete="email" />
          </Field>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display text-xl text-primary">Endereço de entrega</h2>

          <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
            <Field label={cepLoading ? "CEP (buscando…)" : "CEP"} error={errors.cep}>
              <Input
                value={form.cep}
                onChange={(e) => set("cep", e.target.value)}
                onBlur={lookupCep}
                inputMode="numeric"
                autoComplete="postal-code"
                placeholder="00000-000"
                aria-invalid={errors.cep ? true : undefined}
              />
            </Field>
            <Field label="Rua" error={errors.street}>
              <Input
                value={form.street}
                onChange={(e) => set("street", e.target.value)}
                autoComplete="address-line1"
                aria-invalid={errors.street ? true : undefined}
              />
            </Field>
          </div>

          <div className="grid grid-cols-[1fr_2fr] gap-4">
            <Field label="Número" error={errors.number}>
              <Input
                value={form.number}
                onChange={(e) => set("number", e.target.value)}
                inputMode="numeric"
                aria-invalid={errors.number ? true : undefined}
              />
            </Field>
            <Field label="Complemento (opcional)" error={errors.complement}>
              <Input
                value={form.complement}
                onChange={(e) => set("complement", e.target.value)}
                placeholder="Apto, bloco, referência"
              />
            </Field>
          </div>

          <Field label="Bairro" error={errors.district}>
            <Input
              value={form.district}
              onChange={(e) => set("district", e.target.value)}
              autoComplete="address-level3"
              aria-invalid={errors.district ? true : undefined}
            />
          </Field>

          <div className="grid grid-cols-[2fr_1fr] gap-4">
            <Field label="Cidade" error={errors.city}>
              <Input
                value={form.city}
                onChange={(e) => set("city", e.target.value)}
                autoComplete="address-level2"
                aria-invalid={errors.city ? true : undefined}
              />
            </Field>
            <Field label="UF" error={errors.state}>
              <Input
                value={form.state}
                onChange={(e) => set("state", e.target.value.toUpperCase())}
                maxLength={2}
                autoComplete="address-level1"
                placeholder="MG"
                aria-invalid={errors.state ? true : undefined}
              />
            </Field>
          </div>
        </section>
      </div>

      <aside className="w-full shrink-0 rounded-xl border bg-card p-5 sm:p-6 lg:sticky lg:top-24 lg:w-80">
        <h2 className="font-display text-xl text-primary">Resumo</h2>
        <ul className="mt-4 flex flex-col gap-2 text-sm">
          {items.map((item) => (
            <li key={item.variantId} className="flex justify-between gap-2">
              <span className="text-muted-foreground">
                {item.quantity}× {item.productName}
                <span className="block text-xs">{item.variantLabel}</span>
              </span>
              <span className="tabular-nums">
                {formatBRL(priceFor(item, paymentMethod ?? "pix") * item.quantity)}
              </span>
            </li>
          ))}
        </ul>

        <div className="mt-4 border-t pt-4">
          <p className="text-sm font-medium">Frete</p>
          {freightLoading ? (
            <p className="mt-1 text-sm text-muted-foreground">Calculando frete…</p>
          ) : freight.length > 0 ? (
            <div className="mt-2 flex flex-col gap-2">
              {freight.map((option) => (
                <label
                  key={option.id}
                  className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border p-3 text-base transition-colors has-[:checked]:border-primary has-[:checked]:bg-secondary"
                >
                  <input
                    type="radio"
                    name="frete"
                    value={option.id}
                    checked={freightId === option.id}
                    onChange={() => setFreightId(option.id)}
                    className="size-4 shrink-0 accent-primary"
                  />
                  <span className="flex-1">
                    {[option.company, option.name].filter(Boolean).join(" ")}
                    {option.tag ? (
                      <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                        {option.tag}
                      </span>
                    ) : null}
                    <span className="block text-sm text-muted-foreground">
                      {totalDeadlineLabel(option.deliveryDays)}
                    </span>
                  </span>
                  <span className="tabular-nums">{formatBRL(option.priceCents)}</span>
                </label>
              ))}
              <p className="text-sm text-muted-foreground">
                Cada peça é feita à mão: a produção leva até {PRODUCTION_DAYS} dias a partir da
                confirmação do pagamento. {READY_STOCK_NOTE}
              </p>
            </div>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">
              {freightMsg ?? "Preencha o CEP para calcular."}
            </p>
          )}
        </div>

        <fieldset className="mt-4 border-t pt-4">
          <legend className="pt-4 text-sm font-medium">Forma de pagamento</legend>
          <div className="mt-2 flex flex-col gap-2">
            {(["pix", "card"] as const).map((method) => {
              const itemsCents = method === "pix" ? totals.pixCents : totals.cardCents;
              return (
                <label
                  key={method}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3 text-sm ${
                    paymentMethod === method ? "border-primary bg-secondary/50" : ""
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={method}
                      checked={paymentMethod === method}
                      onChange={() => setPaymentMethod(method)}
                      className="size-4 accent-primary"
                    />
                    <span className="font-medium">{PAYMENT_METHOD_LABEL[method]}</span>
                  </span>
                  <span className="tabular-nums">{formatBRL(itemsCents + freightCents)}</span>
                </label>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            O preço dos produtos muda conforme a forma. No Mercado Pago aparecem só as opções da
            forma escolhida.
          </p>
        </fieldset>

        <div className="mt-4 flex justify-between border-t pt-4 text-sm">
          <span className="text-muted-foreground">
            Subtotal{paymentMethod ? ` (${PAYMENT_METHOD_LABEL[paymentMethod]})` : " (Pix)"}
          </span>
          <span className="tabular-nums">{formatBRL(subtotal)}</span>
        </div>
        {discountLines.map((line) => (
          <div key={line.kind} className="mt-1 flex justify-between text-sm">
            <span className="text-muted-foreground">
              {DISCOUNT_LABEL[line.kind]} ({formatPercentBp(line.bp)})
            </span>
            <span className="tabular-nums text-primary">− {formatBRL(line.cents)}</span>
          </div>
        ))}
        {discountLines.some((l) => l.kind === "first_purchase") ? (
          <p className="mt-1 text-xs text-muted-foreground">
            O desconto de primeira compra é confirmado pelo CPF ao criar o pedido.
          </p>
        ) : null}
        {selectedFreight ? (
          <div className="mt-1 flex justify-between text-sm">
            <span className="text-muted-foreground">Frete</span>
            <span className="tabular-nums">{formatBRL(selectedFreight.priceCents)}</span>
          </div>
        ) : null}
        <div className="mt-2 flex justify-between text-base font-medium">
          <span>Total</span>
          <span className="tabular-nums">{formatBRL(total)}</span>
        </div>

        <label className="mt-6 flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(e) => setAcceptedTerms(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <span>
            Li e aceito os{" "}
            <a href="/termos" target="_blank" rel="noopener" className="underline">
              termos de uso
            </a>{" "}
            e a{" "}
            <a href="/trocas-devolucoes" target="_blank" rel="noopener" className="underline">
              política de trocas e devoluções
            </a>
            .
          </span>
        </label>

        {generalError ? (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {generalError}
          </p>
        ) : null}

        <Button type="submit" size="lg" className="mt-4 w-full text-base" disabled={submitting}>
          {submitting ? "Criando pedido…" : "Criar pedido"}
        </Button>
        <p className="mt-2 text-center text-xs text-muted-foreground">
          O pagamento entra na próxima etapa.
        </p>
      </aside>
    </form>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    // O input real vem via {children} dentro do <label> (associacao implicita e
    // valida); o Biome so nao enxerga isso atraves da prop children.
    // biome-ignore lint/a11y/noLabelWithoutControl: input renderizado como children
    <label className="flex min-w-0 flex-col gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {error ? <span className="text-sm text-destructive">{error}</span> : null}
    </label>
  );
}
