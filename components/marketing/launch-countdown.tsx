"use client";

import { useEffect, useState, useTransition } from "react";
import { Loader2, Mail } from "lucide-react";
import { toast } from "sonner";
import { subscribeLaunchInterest } from "@/app/launch/actions";

type Parts = { days: number; hours: number; minutes: number; seconds: number };

function diffParts(targetMs: number, nowMs: number): Parts {
  const total = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

export function LaunchCountdown({ targetIso }: { targetIso: string }) {
  const targetMs = Date.parse(targetIso);
  // null until mount so server and client render identical markup (no
  // hydration flash / layout shift from the clock itself).
  const [parts, setParts] = useState<Parts | null>(null);

  useEffect(() => {
    const tick = () => {
      const p = diffParts(targetMs, Date.now());
      setParts(p);
      // When the clock hits zero, reload once — the middleware gate has
      // flipped, so "/" now serves the real homepage.
      if (p.days === 0 && p.hours === 0 && p.minutes === 0 && p.seconds === 0) {
        window.location.assign("/");
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [targetMs]);

  return (
    <div className="mt-12 w-full max-w-md">
      {/* Fixed-height grid with tabular numerals — zero layout shift as
          digits change or hydrate in. */}
      <div className="grid grid-cols-4 gap-2 sm:gap-3">
        {(
          [
            ["Days", parts?.days],
            ["Hours", parts?.hours],
            ["Minutes", parts?.minutes],
            ["Seconds", parts?.seconds],
          ] as const
        ).map(([label, value]) => (
          <div
            key={label}
            className="rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] py-4 sm:py-5"
          >
            <div className="h-10 sm:h-12 grid place-items-center text-3xl sm:text-4xl font-bold tabular-nums">
              {value === null ? "--" : String(value).padStart(2, "0")}
            </div>
            <div className="mt-1 text-[10px] sm:text-[11px] uppercase tracking-widest text-[#666]">
              {label}
            </div>
          </div>
        ))}
      </div>

      <NotifyForm />
    </div>
  );
}

function NotifyForm() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await subscribeLaunchInterest(email);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setDone(true);
    });
  }

  if (done) {
    return (
      <p className="mt-8 text-sm text-emerald-300">
        You&apos;re on the list — we&apos;ll email you at launch.
      </p>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="mt-8 flex items-center gap-2 rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-1.5"
    >
      <div className="flex items-center gap-2 flex-1 min-w-0 pl-2">
        <Mail className="h-4 w-4 text-[#555] shrink-0" />
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Get notified at launch"
          className="w-full bg-transparent text-sm text-white placeholder:text-[#555] outline-none h-9"
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="h-9 shrink-0 rounded-lg bg-white text-black text-xs font-semibold px-4 hover:bg-white/90 transition-colors disabled:opacity-50"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Notify me"}
      </button>
    </form>
  );
}
