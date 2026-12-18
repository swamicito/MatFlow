import { redirect } from "next/navigation";
import { getCurrentStudentIdentityState } from "@/lib/auth/current-student";
import { getPortalDashboard } from "./actions";
import { PortalHome } from "@/components/portal/portal-home";
import { NoStudentProfile } from "@/components/portal/no-student-profile";

export const dynamic = "force-dynamic";

export default async function PortalPage() {
  const { authenticated, identity } = await getCurrentStudentIdentityState();
  if (!authenticated) redirect("/login");
  if (!identity) return <NoStudentProfile />;

  const data = await getPortalDashboard(identity.studentId);
  if (!data) return <NoStudentProfile />;

  return <PortalHome data={data} />;
}
