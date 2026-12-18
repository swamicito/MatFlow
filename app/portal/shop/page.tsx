import { redirect } from "next/navigation";
import { getCurrentStudentIdentityState } from "@/lib/auth/current-student";
import { getPortalDashboard, getGymProducts, getGymPaymentsReady } from "../actions";
import { ShopClient } from "@/components/portal/shop-client";
import { NoStudentProfile } from "@/components/portal/no-student-profile";

export const dynamic = "force-dynamic";

const EMPTY_CREDITS = { class_credits: 0, gift_card_balance_cents: 0 };

export default async function ShopPage() {
  const { authenticated, identity } = await getCurrentStudentIdentityState();
  if (!authenticated) redirect("/login");
  if (!identity) return <NoStudentProfile />;

  const data = await getPortalDashboard(identity.studentId);
  const gymId = data?.student.gym_id;
  const [products, paymentsReady] = gymId
    ? await Promise.all([getGymProducts(gymId), getGymPaymentsReady(gymId)])
    : [[], false];

  return (
    <ShopClient
      studentId={identity.studentId}
      credits={data?.credits ?? EMPTY_CREDITS}
      purchases={data?.purchases ?? []}
      memberships={data?.memberships ?? []}
      products={products}
      paymentsReady={paymentsReady}
    />
  );
}
