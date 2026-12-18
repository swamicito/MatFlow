/* eslint-disable @typescript-eslint/no-explicit-any */
import { FrontdeskClient } from "@/components/frontdesk/frontdesk-client";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentGymId } from "@/lib/auth/current-gym";
import type { Database } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Front Desk · MatFlow" };

// ── Types ────────────────────────────────────────────────────────────────────

type Student = Database["public"]["Tables"]["students"]["Row"];

export type FrontdeskClass = {
  id: string;
  title: string;
  instructor_name: string;
  start_time: string;
  end_time: string;
};

export type CheckinStudent = Pick<
  Student,
  "id" | "full_name" | "phone" | "belt_rank" | "status"
> & {
  last_checked_in_at: string | null;
  /** True only when EVERY enabled+required template is signed (or none exist). */
  has_waiver: boolean;
  /** Keys of signed waivers: "id:<template uuid>" and/or "name:<lowercased type>". */
  signedWaiverKeys: string[];
};

export type RecentCheckin = {
  attendance_id: string;
  student_id: string;
  student_name: string;
  class_type: string | null;
  checked_in_at: string;
};

export type TodayCheckin = {
  attendance_id: string;
  student_id: string;
  student_name: string;
  class_type: string | null;
  checked_in_at: string;
  has_waiver: boolean;
};

export type WaiverTemplate = {
  id: string;
  name: string;
  body: string | null;
  required: boolean;
  enabled: boolean;
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function todayIso(): string {
  const now = new Date();
  // Day resets at 6 AM UTC — mirrors the same boundary used in actions.ts.
  if (now.getUTCHours() < 6) {
    now.setUTCDate(now.getUTCDate() - 1);
  }
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function FrontdeskPage() {
  const supabase = createAdminClient() as any;
  const gymId = await getCurrentGymId();

  const todayDow = new Date().getDay();
  const iso = todayIso();
  const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();

  let students: CheckinStudent[] = [];
  let todaysClasses: FrontdeskClass[] = [];
  let recentCheckins: RecentCheckin[] = [];
  let todayCheckins: TodayCheckin[] = [];
  let waiverTemplates: WaiverTemplate[] = [];
  let todayCount = 0;
  let activeStudents = 0;
  let gymName = "MatFlow";

  if (gymId) {
    const [gymRes, studentsRes, classesRes, templatesRes] = await Promise.all([
      supabase.from("gyms").select("name").eq("id", gymId).maybeSingle(),
      supabase
        .from("students")
        .select("id, full_name, phone, belt_rank, status")
        .eq("gym_id", gymId)
        .in("status", ["active", "trial"])
        .order("full_name"),
      supabase
        .from("classes")
        .select("id, title, instructor_name, start_time, end_time")
        .eq("gym_id", gymId)
        .eq("day_of_week", todayDow)
        .order("start_time"),
      supabase
        .from("waiver_templates")
        .select("id, name, body, required, enabled")
        .eq("gym_id", gymId)
        .eq("enabled", true)
        .order("required", { ascending: false })
        .order("name"),
    ]);

    gymName = gymRes.data?.name ?? gymName;
    todaysClasses = classesRes.data ?? [];
    waiverTemplates = (templatesRes.data ?? []).map((t: any) => ({
      id: t.id as string,
      name: t.name as string,
      body: (t.body as string | null) ?? null,
      required: Boolean(t.required),
      enabled: Boolean(t.enabled),
    }));

    const studentRows: any[] = studentsRes.data ?? [];
    const studentIds: string[] = studentRows.map((s) => s.id);
    activeStudents = studentRows.filter((s) => s.status === "active").length;

    if (studentIds.length > 0) {
      const [attendanceRes, recentRes, todayRes, waiversRes] = await Promise.all([
        supabase
          .from("attendance")
          .select("student_id, checked_in_at")
          .in("student_id", studentIds)
          .order("checked_in_at", { ascending: false }),
        supabase
          .from("attendance")
          .select("id, student_id, class_type, checked_in_at")
          .in("student_id", studentIds)
          .gte("checked_in_at", thirtyMinAgo)
          .order("checked_in_at", { ascending: false })
          .limit(15),
        supabase
          .from("attendance")
          .select("id, student_id, class_type, checked_in_at")
          .in("student_id", studentIds)
          .eq("class_date", iso)
          .order("checked_in_at", { ascending: false }),
        supabase
          .from("waivers")
          .select("student_id, waiver_template_id, waiver_type")
          .in("student_id", studentIds),
      ]);

      const requiredTemplates = waiverTemplates.filter(
        (t) => t.required && Boolean(t.body?.trim()),
      );

      // Per-student signed keys — a student is compliant only when EVERY
      // required template has a matching signature (by template id, or by the
      // waiver_type name snapshot for rows signed before templates existed).
      const keysByStudent = new Map<string, Set<string>>();
      for (const w of waiversRes.data ?? []) {
        const sid = w.student_id as string;
        const set = keysByStudent.get(sid) ?? new Set<string>();
        if (w.waiver_template_id) set.add(`id:${w.waiver_template_id}`);
        const nm = String(w.waiver_type ?? "").trim().toLowerCase();
        if (nm) set.add(`name:${nm}`);
        keysByStudent.set(sid, set);
      }

      function waiverComplete(sid: string): boolean {
        if (requiredTemplates.length === 0) return true;
        const keys = keysByStudent.get(sid);
        if (!keys) return false;
        return requiredTemplates.every(
          (t) =>
            keys.has(`id:${t.id}`) ||
            keys.has(`name:${t.name.trim().toLowerCase()}`),
        );
      }

      const latestByStudent: Record<string, string> = {};
      for (const a of attendanceRes.data ?? []) {
        if (!latestByStudent[a.student_id]) {
          latestByStudent[a.student_id] = a.checked_in_at;
        }
      }

      const nameById = new Map<string, string>(
        studentRows.map((s) => [s.id, s.full_name]),
      );

      students = studentRows.map((s) => ({
        ...s,
        last_checked_in_at: latestByStudent[s.id] ?? null,
        has_waiver: waiverComplete(s.id),
        signedWaiverKeys: Array.from(keysByStudent.get(s.id) ?? []),
      }));

      recentCheckins = (recentRes.data ?? []).map((a: any) => ({
        attendance_id: a.id,
        student_id: a.student_id,
        student_name: nameById.get(a.student_id) ?? "Unknown",
        class_type: a.class_type,
        checked_in_at: a.checked_in_at,
      }));

      const todayRows: any[] = todayRes.data ?? [];
      todayCount = todayRows.length;
      todayCheckins = todayRows.map((a: any) => ({
        attendance_id: a.id,
        student_id: a.student_id,
        student_name: nameById.get(a.student_id) ?? "Unknown",
        class_type: a.class_type,
        checked_in_at: a.checked_in_at,
        has_waiver: waiverComplete(a.student_id),
      }));
    } else {
      students = studentRows.map((s) => ({
        ...s,
        last_checked_in_at: null,
        has_waiver: true,
        signedWaiverKeys: [] as string[],
      }));
    }
  }

  return (
    <FrontdeskClient
      students={students}
      todaysClasses={todaysClasses}
      recentCheckins={recentCheckins}
      todayCheckins={todayCheckins}
      waiverTemplates={waiverTemplates}
      stats={{ todayCount, activeStudents }}
      gymName={gymName}
    />
  );
}
