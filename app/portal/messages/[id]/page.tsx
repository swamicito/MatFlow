import { redirect, notFound } from "next/navigation";
import { getCurrentStudentIdentityState } from "@/lib/auth/current-student";
import { getStudentConversationDetail } from "@/app/(dashboard)/messages/actions";
import { PortalThread } from "@/components/portal/portal-thread";
import { NoStudentProfile } from "@/components/portal/no-student-profile";

export const dynamic = "force-dynamic";

export default async function PortalConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const { authenticated, identity } = await getCurrentStudentIdentityState();
  if (!authenticated) redirect("/login");
  if (!identity) return <NoStudentProfile />;

  const detail = await getStudentConversationDetail(id, identity.studentId);
  if (!detail) notFound();

  return <PortalThread detail={detail} studentId={identity.studentId} />;
}
