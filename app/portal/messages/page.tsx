import { redirect } from "next/navigation";
import { getCurrentStudentIdentityState } from "@/lib/auth/current-student";
import { listStudentConversations } from "@/app/(dashboard)/messages/actions";
import { PortalMessages } from "@/components/portal/portal-messages";
import { NoStudentProfile } from "@/components/portal/no-student-profile";

export const dynamic = "force-dynamic";

export default async function PortalMessagesPage() {
  const { authenticated, identity } = await getCurrentStudentIdentityState();
  if (!authenticated) redirect("/login");
  if (!identity) return <NoStudentProfile />;

  const conversations = await listStudentConversations(identity.studentId);

  return <PortalMessages conversations={conversations} />;
}
