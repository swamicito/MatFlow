"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, AlertCircle, Banknote, CreditCard, Smartphone } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { formatMoney } from "@/lib/billing";
import { cn } from "@/lib/utils";

export type CollectionEntry = {
  date: string; // ISO yyyy-mm-dd
  student_name: string;
  plan_name: string;
  amount_cents: number;
  method: "cash" | "zelle" | "stripe";
  kind: "overdue" | "upcoming";
};

const METHOD_META = {
  cash:   { label: "Cash",   icon: Banknote,    dot: "bg-emerald-400", text: "text-emerald-300" },
  zelle:  { label: "Zelle",  icon: Smartphone,  dot: "bg-purple-400",  text: "text-purple-300" },
  stripe: { label: "Stripe", icon: CreditCard,  dot: "bg-indigo-400",  text: "text-indigo-300" },
} as const;

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function prettyDay(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00`);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

export function CollectionsCalendar({ collections }: { collections: CollectionEntry[] }) {
  const todayIso = iso(new Date());
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [selected, setSelected] = useState<string | null>(todayIso);

  const overdue = useMemo(
    () => collections.filter((c) => c.kind === "overdue").sort((a, b) => a.date.localeCompare(b.date)),
    [collections],
  );
  const upcoming = useMemo(
    () => collections.filter((c) => c.kind === "upcoming"),
    [collections],
  );
  const byDate = useMemo(() => {
    const map = new Map<string, CollectionEntry[]>();
    for (const c of upcoming) {
      const arr = map.get(c.date) ?? [];
      arr.push(c);
      map.set(c.date, arr);
    }
    return map;
  }, [upcoming]);

  // Month grid: Sunday-start weeks covering the cursor month.
  const weeks = useMemo(() => {
    const first = new Date(cursor.year, cursor.month, 1);
    const start = new Date(first);
    start.setDate(1 - first.getDay());
    const out: string[][] = [];
    const d = new Date(start);
    for (let w = 0; w < 6; w++) {
      const week: string[] = [];
      for (let i = 0; i < 7; i++) {
        week.push(iso(d));
        d.setDate(d.getDate() + 1);
      }
      out.push(week);
      // Stop once we've passed the month's end week
      if (d.getMonth() !== cursor.month && d.getDate() > 7) break;
    }
    return out;
  }, [cursor]);

  const monthLabel = new Date(cursor.year, cursor.month, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  function shift(delta: number) {
    setCursor((c) => {
      const d = new Date(c.year, c.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  }

  function goToday() {
    const d = new Date();
    setCursor({ year: d.getFullYear(), month: d.getMonth() });
    setSelected(iso(d));
  }

  const selectedEntries = selected ? byDate.get(selected) ?? [] : [];
  const overdueTotal = overdue.reduce((a, c) => a + c.amount_cents, 0);
  const monthTotal = upcoming
    .filter((c) => {
      const d = new Date(`${c.date}T00:00:00`);
      return d.getFullYear() === cursor.year && d.getMonth() === cursor.month;
    })
    .reduce((a, c) => a + c.amount_cents, 0);

  if (collections.length === 0) {
    return (
      <Card className="bg-[#0a0a0a] border-[#1f1f1f] shadow-none">
        <CardContent className="p-6">
          <h2 className="text-base font-medium text-white">Collections calendar</h2>
          <p className="text-sm text-muted-foreground mt-2">
            No upcoming payments on the books yet. Once members have active memberships, expected collections show up here by date.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="bg-[#0a0a0a] border-[#1f1f1f] shadow-none">
      <CardContent className="p-6 space-y-5">
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-base font-medium text-white">Collections calendar</h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              {formatMoney(monthTotal)} expected in {monthLabel}
              {overdue.length > 0 && (
                <span className="text-red-400"> · {formatMoney(overdueTotal)} overdue</span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => shift(-1)} className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-[#222] hover:bg-[#111] transition-colors" aria-label="Previous month">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button onClick={goToday} className="h-8 px-3 text-xs rounded-md border border-[#222] hover:bg-[#111] transition-colors">
              Today
            </button>
            <button onClick={() => shift(1)} className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-[#222] hover:bg-[#111] transition-colors" aria-label="Next month">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {overdue.length > 0 && (
          <div className="rounded-md border border-red-500/30 bg-red-500/5 px-4 py-3">
            <div className="flex items-center gap-2 text-red-300 text-sm font-medium mb-2">
              <AlertCircle className="h-4 w-4" />
              {overdue.length} payment{overdue.length > 1 ? "s" : ""} waiting to be collected — {formatMoney(overdueTotal)}
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1.5">
              {overdue.map((c, i) => (
                <div key={i} className="text-sm text-red-200/80 flex items-center gap-1.5">
                  <span className={cn("h-1.5 w-1.5 rounded-full", METHOD_META[c.method].dot)} />
                  <span className="font-medium text-red-200">{c.student_name}</span>
                  <span>{formatMoney(c.amount_cents)}</span>
                  <span className="text-red-300/50 text-xs">since {prettyDay(c.date)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="grid grid-cols-7 text-center text-[11px] uppercase tracking-wide text-muted-foreground/60 pb-2">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="border-t border-l border-[#1a1a1a] rounded-sm overflow-hidden">
            {weeks.map((week, wi) => (
              <div key={wi} className="grid grid-cols-7">
                {week.map((dayIso) => {
                  const d = new Date(`${dayIso}T00:00:00`);
                  const inMonth = d.getMonth() === cursor.month;
                  const entries = byDate.get(dayIso) ?? [];
                  const isToday = dayIso === todayIso;
                  const isSelected = dayIso === selected;
                  return (
                    <button
                      key={dayIso}
                      onClick={() => setSelected(isSelected ? null : dayIso)}
                      className={cn(
                        "min-h-[64px] md:min-h-[76px] border-b border-r border-[#1a1a1a] p-1.5 text-left align-top transition-colors",
                        inMonth ? "bg-transparent" : "bg-[#060606] opacity-40",
                        isSelected ? "bg-[#141414]" : "hover:bg-[#101010]",
                      )}
                    >
                      <div className={cn(
                        "text-xs w-5 h-5 flex items-center justify-center rounded-full mb-1",
                        isToday ? "bg-white text-black font-semibold" : "text-muted-foreground",
                      )}>
                        {d.getDate()}
                      </div>
                      <div className="space-y-0.5">
                        {entries.slice(0, 2).map((c, i) => (
                          <div key={i} className="flex items-center gap-1 min-w-0">
                            <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", METHOD_META[c.method].dot)} />
                            <span className="text-[11px] leading-tight truncate text-neutral-300">
                              {c.student_name.split(" ")[0]}
                            </span>
                          </div>
                        ))}
                        {entries.length > 2 && (
                          <div className="text-[10px] text-muted-foreground pl-2.5">+{entries.length - 2} more</div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {selected && selectedEntries.length > 0 && (
          <div className="rounded-md border border-[#222] bg-[#0d0d0d] px-4 py-3">
            <div className="text-sm font-medium text-white mb-2">{prettyDay(selected)}</div>
            <div className="divide-y divide-[#1a1a1a]">
              {selectedEntries.map((c, i) => {
                const Meta = METHOD_META[c.method];
                return (
                  <div key={i} className="py-2 flex items-center gap-3 text-sm">
                    <Meta.icon className={cn("h-4 w-4 shrink-0", Meta.text)} />
                    <span className="font-medium text-neutral-100">{c.student_name}</span>
                    <span className="text-muted-foreground">{c.plan_name}</span>
                    <span className="ml-auto font-medium">{formatMoney(c.amount_cents)}</span>
                    <span className={cn("text-xs", Meta.text)}>{Meta.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          {(Object.keys(METHOD_META) as (keyof typeof METHOD_META)[]).map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <span className={cn("h-1.5 w-1.5 rounded-full", METHOD_META[k].dot)} />
              {METHOD_META[k].label}
            </span>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
