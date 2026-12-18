import { Shield } from "lucide-react";

export function NoStudentProfile() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-2xl border border-[#1f1f1f] bg-[#0a0a0a]">
        <Shield className="h-7 w-7 text-[#555]" />
      </div>
      <div className="space-y-1.5">
        <h1 className="text-xl font-semibold text-white">
          No student profile at this gym
        </h1>
        <p className="mx-auto max-w-sm text-sm text-[#777]">
          Your sign-in is not linked to a student record for the currently active
          gym. Switch gyms or ask the gym to link your student profile.
        </p>
      </div>
    </div>
  );
}
