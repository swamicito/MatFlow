import { redirect } from "next/navigation";
import { getCurrentStudentIdentityState } from "@/lib/auth/current-student";
import { getPortalDashboard } from "../actions";
import { MembershipClient } from "@/components/portal/membership-client";
import { NoStudentProfile } from "@/components/portal/no-student-profile";

export const dynamic = "force-dynamic";

const EMPTY_CREDITS = { class_credits: 0, gift_card_balance_cents: 0 };

export default async function MembershipPage() {
  const { authenticated, identity } = await getCurrentStudentIdentityState();
  if (!authenticated) redirect("/login");
  if (!identity) return <NoStudentProfile />;

  const data = await getPortalDashboard(identity.studentId);

  return (
    <MembershipClient
      studentId={identity.studentId}
      memberships={data?.memberships ?? []}
      credits={data?.credits ?? EMPTY_CREDITS}
    />
  );
}
