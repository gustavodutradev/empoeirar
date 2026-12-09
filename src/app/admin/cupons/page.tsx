import {
  CouponConfigForm,
  InactivateCouponForm,
  RegisterPostForm,
} from "@/components/site/admin-coupons";
import { requireAdmin } from "@/lib/admin/guard";
import {
  COUPON_EVENT_LABEL,
  COUPON_STATUS_LABEL,
  effectiveStatus,
  formatPercentBp,
} from "@/lib/coupons/format";
import { isLinkConfigured } from "@/lib/coupons/link";
import { formatDateTime } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";

const LIMIT = 200;

type Coupon = {
  id: string;
  campaign_id: string;
  user_id: string | null;
  status: string;
  percent_bp: number;
  claim_expires_at: string | null;
  activated_at: string | null;
  expires_at: string | null;
  used_at: string | null;
  inactivated_reason: string | null;
  created_at: string;
  instagram_account: { username: string } | null;
};

export default async function AdminCuponsPage() {
  // Admin conferido aqui; a RLS (is_admin) é quem libera ler cupons de todos.
  const { supabase } = await requireAdmin();

  const [{ data: settings }, { data: campaigns }, { data: couponRows }] = await Promise.all([
    supabase.from("coupon_settings").select("max_total_bp").eq("id", 1).maybeSingle(),
    supabase
      .from("coupon_campaign")
      .select("id, kind, name, active, step_bp, max_bp, claim_days, valid_days"),
    supabase
      .from("coupon")
      .select(
        "id, campaign_id, user_id, status, percent_bp, claim_expires_at, activated_at, expires_at, used_at, inactivated_reason, created_at, instagram_account(username)",
      )
      .order("created_at", { ascending: false })
      .limit(LIMIT),
  ]);

  const coupons = (couponRows ?? []) as unknown as Coupon[];
  const ids = coupons.map((c) => c.id);
  const { data: events } = ids.length
    ? await supabase
        .from("coupon_event")
        .select("id, coupon_id, kind, from_bp, to_bp, note, created_at")
        .in("coupon_id", ids)
        .order("created_at", { ascending: true })
    : { data: [] };

  // E-mail do dono: auth.users só é legível com service_role. Seguro aqui
  // porque requireAdmin já barrou quem não é admin, e só o e-mail sai.
  const emails = await loadEmails([
    ...new Set(coupons.map((c) => c.user_id).filter(Boolean)),
  ] as string[]);

  const fp = campaigns?.find((c) => c.kind === "first_purchase");
  const post = campaigns?.find((c) => c.kind === "instagram_post");
  const now = new Date();

  return (
    <div className="flex flex-col gap-10">
      <section>
        <h1 className="font-display text-2xl text-primary">Cupons</h1>
        {fp && post ? (
          <CouponConfigForm
            maxTotalBp={settings?.max_total_bp ?? 2000}
            fp={{ active: fp.active, bp: fp.step_bp }}
            post={{
              active: post.active,
              stepBp: post.step_bp,
              maxBp: post.max_bp,
              claimDays: post.claim_days ?? 7,
              validDays: post.valid_days ?? 7,
            }}
          />
        ) : (
          <p className="mt-2 text-sm text-destructive">
            Campanhas não encontradas. A migration rodou?
          </p>
        )}
      </section>

      <section>
        <h2 className="font-display text-xl text-primary">Registrar postagem</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Viu um story marcando a loja? Registre o @ aqui. O site diz o que aconteceu (link novo,
          upgrade ou teto) e já monta a DM para você colar no Instagram.
        </p>
        {isLinkConfigured() ? (
          <RegisterPostForm />
        ) : (
          <p className="mt-2 text-sm text-destructive">
            Falta configurar COUPON_LINK_SECRET no servidor para gerar links.
          </p>
        )}
      </section>

      {[post, fp].map((camp) =>
        camp ? (
          <section key={camp.id}>
            <h2 className="font-display text-xl text-primary">{camp.name}</h2>
            <div className="mt-3 overflow-x-auto rounded-xl border">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-secondary/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-normal">Usuário</th>
                    <th className="px-3 py-2 font-normal">Status</th>
                    <th className="px-3 py-2 font-normal">Desconto acumulado</th>
                    <th className="px-3 py-2 font-normal">Data</th>
                    <th className="px-3 py-2 font-normal">Motivo inativação</th>
                  </tr>
                </thead>
                {coupons
                  .filter((c) => c.campaign_id === camp.id)
                  .map((c) => {
                    const status = effectiveStatus(c, now);
                    const trail = (events ?? []).filter((e) => e.coupon_id === c.id);
                    const who = [
                      c.instagram_account ? `@${c.instagram_account.username}` : null,
                      c.user_id ? (emails.get(c.user_id) ?? "conta do site") : null,
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <tbody key={c.id} className="border-t">
                        <tr>
                          <td className="px-3 py-2">
                            <details>
                              <summary className="cursor-pointer break-all">{who || "—"}</summary>
                              <ol className="mt-2 flex flex-col gap-1 text-xs text-muted-foreground">
                                {trail.map((e) => (
                                  <li key={e.id}>
                                    {formatDateTime(e.created_at)} ·{" "}
                                    {COUPON_EVENT_LABEL[e.kind] ?? e.kind}
                                    {e.from_bp !== null && e.to_bp !== null && e.from_bp !== e.to_bp
                                      ? ` (${formatPercentBp(e.from_bp)} → ${formatPercentBp(e.to_bp)})`
                                      : e.to_bp !== null
                                        ? ` (${formatPercentBp(e.to_bp)})`
                                        : ""}
                                    {e.note && e.kind === "inactivated" ? `: ${e.note}` : ""}
                                  </li>
                                ))}
                              </ol>
                              {["pending_claim", "active", "expired"].includes(status) ? (
                                <InactivateCouponForm couponId={c.id} />
                              ) : null}
                            </details>
                          </td>
                          <td className="px-3 py-2">{COUPON_STATUS_LABEL[status]}</td>
                          <td className="px-3 py-2 tabular-nums">
                            {formatPercentBp(c.percent_bp)}
                          </td>
                          <td className="px-3 py-2 text-xs">{formatDateTime(c.created_at)}</td>
                          <td className="px-3 py-2 text-xs text-muted-foreground">
                            {c.inactivated_reason ?? ""}
                          </td>
                        </tr>
                      </tbody>
                    );
                  })}
              </table>
            </div>
            {coupons.length === LIMIT ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Mostrando os {LIMIT} mais recentes.
              </p>
            ) : null}
          </section>
        ) : null,
      )}
    </div>
  );
}

async function loadEmails(userIds: string[]): Promise<Map<string, string>> {
  const admin = createAdminClient();
  const pairs = await Promise.all(
    userIds.map(async (id) => {
      const { data } = await admin.auth.admin.getUserById(id);
      return [id, data.user?.email ?? ""] as const;
    }),
  );
  return new Map(pairs.filter(([, email]) => email));
}
