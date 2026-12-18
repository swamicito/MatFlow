"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { navItems } from "@/lib/nav";
import { can } from "@/lib/permissions";
import { ROLE_LABEL } from "@/lib/permissions";
import { useMessageAlerts } from "@/components/layout/message-alerts";
import type { UserRole } from "@/lib/supabase/types";

export function Sidebar({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const visibleItems = navItems.filter((item) => can(role, item.requires));
  const { totalUnread } = useMessageAlerts();

  return (
    <aside className="hidden md:flex md:flex-col w-64 shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      <div className="h-16 flex items-center px-6 border-b border-sidebar-border">
        <Link href="/dashboard">
          <img src="/logo-full.png" alt="MatFlow" className="h-9 w-auto" />
        </Link>
      </div>

      <nav className="flex-1 px-3 py-6 space-y-1">
        {visibleItems.map((item) => {
          const active =
            pathname === item.href || pathname.startsWith(item.href + "/");
          const Icon = item.icon;
          const isMessages = item.href === "/messages";
          const showUnread = isMessages && totalUnread > 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                "text-[#aaaaaa] hover:text-white hover:bg-[#111111]",
                active && "bg-[#111111] text-white",
              )}
            >
              <Icon className="h-4 w-4" />
              <span className="flex-1">{item.label}</span>
              {showUnread && (
                <span className="relative inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white tabular-nums">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-60 animate-ping" />
                  <span className="relative">{totalUnread > 99 ? "99+" : totalUnread}</span>
                </span>
              )}
              {item.rightIcon && <item.rightIcon className="h-3.5 w-3.5 opacity-40" />}
            </Link>
          );
        })}
      </nav>

      <div className="px-6 py-4 border-t border-sidebar-border space-y-1">
        <p className="text-[10px] uppercase tracking-widest text-[#666]">
          Signed in as
        </p>
        <p className="text-xs text-white font-medium">{ROLE_LABEL[role]}</p>
      </div>
    </aside>
  );
}
