"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, CalendarDays, MessageSquare, CreditCard, Shield } from "lucide-react";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/portal", label: "Home", icon: Home },
  { href: "/portal/schedule", label: "Schedule", icon: CalendarDays },
  { href: "/portal/passport", label: "Passport", icon: Shield },
  { href: "/portal/messages", label: "Messages", icon: MessageSquare },
  { href: "/portal/membership", label: "Billing", icon: CreditCard },
];

export function PortalNav({ unreadMessages = 0 }: { unreadMessages?: number }) {
  const pathname = usePathname();

  function isActive(href: string) {
    return href === "/portal"
      ? pathname === "/portal"
      : pathname === href || pathname.startsWith(href + "/");
  }

  function badge(href: string) {
    return href === "/portal/messages" && unreadMessages > 0 ? unreadMessages : 0;
  }

  return (
    <>
      {/* Desktop: persistent top navigation */}
      <nav className="hidden md:block sticky top-0 z-50 border-b border-[#222] bg-black/95 backdrop-blur-lg">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-8">
          <Link href="/portal" className="text-sm font-bold tracking-tight text-white">
            MatFlow <span className="text-[#666] font-normal">Portal</span>
          </Link>
          <div className="flex items-center gap-1">
            {NAV.map(({ href, label, icon: Icon }) => {
              const count = badge(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    "relative inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
                    isActive(href)
                      ? "bg-white/10 text-white"
                      : "text-[#9CA3AF] hover:bg-[#111] hover:text-white",
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                  {count > 0 && (
                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white px-1 text-[9px] font-bold text-black">
                      {count > 99 ? "99+" : count}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Mobile: bottom navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 border-t border-[#222] bg-black/95 backdrop-blur-lg md:hidden">
        <div className="flex h-16 max-w-md items-center justify-around px-2 mx-auto">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            const count = badge(href);
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex flex-1 flex-col items-center justify-center py-1 transition-all active:scale-95",
                  active ? "text-white" : "text-[#9CA3AF]",
                )}
              >
                <span className="relative">
                  <Icon
                    className={cn(
                      "mb-0.5 h-5 w-5 transition-all",
                      active && "scale-110 text-white",
                    )}
                  />
                  {count > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white px-1 text-[9px] font-bold text-black">
                      {count > 99 ? "99+" : count}
                    </span>
                  )}
                </span>
                <span className="text-[9px] font-medium tracking-wide">{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}