/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { ArrowRight, CreditCard, DollarSign } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireGymId } from "@/lib/auth/current-gym";
import { updateGymPaymentSettings } from "@/app/(dashboard)/settings/gym/actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payment Settings · MatFlow" };

export default async function PaymentSettingsPage() {
  const gymId = await requireGymId();
  const supabase = createAdminClient() as any;
  const { data: gym } = await supabase
    .from("gyms")
    .select("name, zelle_handle, zelle_note")
    .eq("id", gymId)
    .maybeSingle();

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">Payments</h1>
        <p className="text-sm text-[#aaa] mt-1">
          Card billing uses Stripe Connect. Cash and Zelle plans work without Stripe.
        </p>
      </div>

      <section className="rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-6 space-y-4">
        <div className="flex items-start gap-4">
          <div className="h-10 w-10 grid place-items-center rounded-md border border-[#222] bg-black shrink-0">
            <DollarSign className="h-5 w-5 text-[#ccc]" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">Manual payments</h2>
            <p className="text-sm text-[#aaa] mt-1">
              These details appear in Zelle reminder emails. Cash plans do not need a handle.
            </p>
          </div>
        </div>
        <form action={updateGymPaymentSettings} className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-2 text-sm">
            <span className="text-[#ccc]">Zelle handle</span>
            <input
              name="zelle_handle"
              defaultValue={gym?.zelle_handle ?? ""}
              placeholder="pay@example.com or (555) 123-4567"
              className="w-full h-11 rounded-md border border-[#222] bg-black px-3 text-white placeholder:text-[#555]"
            />
          </label>
          <label className="space-y-2 text-sm">
            <span className="text-[#ccc]">Zelle note (optional)</span>
            <input
              name="zelle_note"
              defaultValue={gym?.zelle_note ?? ""}
              placeholder="Pay Steve"
              className="w-full h-11 rounded-md border border-[#222] bg-black px-3 text-white placeholder:text-[#555]"
            />
          </label>
          <div className="sm:col-span-2">
            <button className="h-10 px-4 rounded-md bg-white text-black text-sm font-semibold hover:bg-white/90">
              Save manual payment settings
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-6 flex items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="h-10 w-10 grid place-items-center rounded-md border border-[#222] bg-black shrink-0">
            <CreditCard className="h-5 w-5 text-[#ccc]" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">Card payments</h2>
            <p className="text-sm text-[#aaa] mt-1">
              Stripe Connect is only needed for Card / Stripe plans.
            </p>
          </div>
        </div>
        <Link
          href="/settings/connect"
          className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-[#222] text-sm text-[#ccc] hover:text-white hover:border-[#333]"
        >
          Stripe settings
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </section>
    </div>
  );
}
