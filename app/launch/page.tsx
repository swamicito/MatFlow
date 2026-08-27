import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isLaunched, LAUNCH_AT_ISO } from "@/lib/launch";
import { LaunchCountdown } from "@/components/marketing/launch-countdown";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "MatFlow — Goes Live Soon",
  description:
    "MatFlow is the gym OS for BJJ academies. Scheduling, billing, and student management in one place. We go live soon.",
  robots: { index: false, follow: false },
};

export default function LaunchPage() {
  // Server-side check against the SAME timestamp the middleware gate uses.
  // Once the launch moment passes, /launch bounces straight to the homepage —
  // no redeploy, no client-only hiding.
  if (isLaunched()) redirect("/");

  return (
    <main className="min-h-dvh bg-black text-white flex flex-col">
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-16 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="https://www.mat-flow.net/logo-full.png"
          alt="MatFlow"
          width={200}
          height={56}
          className="h-14 w-auto mb-10"
        />

        <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight">
          MatFlow goes live
        </h1>
        <p className="mt-4 text-base sm:text-lg text-[#888] max-w-md">
          The gym OS for BJJ academies — scheduling, billing, and student
          management in one place.
        </p>

        <LaunchCountdown targetIso={LAUNCH_AT_ISO} />
      </div>

      <footer className="py-6 text-center text-xs text-[#555]">
        <a
          href="mailto:support@mat-flow.net"
          className="hover:text-white transition-colors"
        >
          support@mat-flow.net
        </a>
      </footer>
    </main>
  );
}
