"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, Check, ChevronDown, Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { switchGym } from "@/app/(dashboard)/settings/gym/actions";

export type GymOption = {
  id: string;
  name: string;
  slug: string;
};

export function GymSwitcher({
  gyms,
  activeGymId,
  platformAdmin = false,
}: {
  gyms: GymOption[];
  activeGymId: string | null;
  platformAdmin?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const activeGym = gyms.find((g) => g.id === activeGymId) ?? gyms[0];
  const showMenu = platformAdmin || gyms.length > 1;

  function onSwitch(gymId: string) {
    if (gymId === activeGymId) return;
    startTransition(async () => {
      const result = await switchGym(gymId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Switched to ${gyms.find((g) => g.id === gymId)?.name ?? "gym"}`);
      router.refresh();
    });
  }

  // A one-gym staff member gets a plain label, not a switcher.
  if (!showMenu) {
    return (
      <div className="inline-flex items-center gap-2 h-9 pl-2.5 pr-3 rounded-md border border-[#222] bg-[#0a0a0a] text-sm max-w-[180px]">
        <Building2 className="h-3.5 w-3.5 text-[#888] shrink-0" />
        <span className="truncate text-white text-xs font-medium">
          {activeGym?.name ?? "No Gym"}
        </span>
      </div>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Switch gym"
        className={cn(
          "inline-flex items-center gap-2 h-9 pl-2.5 pr-2 rounded-md border border-[#222] bg-[#0a0a0a] hover:bg-[#111] transition-colors text-sm max-w-[180px]",
          pending && "opacity-60",
        )}
      >
        <Building2 className="h-3.5 w-3.5 text-[#888] shrink-0" />
        <span className="truncate text-white text-xs font-medium">
          {activeGym?.name ?? "Select Gym"}
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-[#666] shrink-0" />
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="start"
        className="bg-[#0a0a0a] border-[#1f1f1f] text-white w-64"
      >
        <p className="px-2 py-1.5 text-[10px] uppercase tracking-widest text-[#555] font-normal">
          {platformAdmin ? "All Gyms" : "Your Gyms"}
        </p>
        <DropdownMenuSeparator className="bg-[#1f1f1f]" />

        {gyms.length === 0 ? (
          <p className="px-2 py-3 text-xs text-[#666]">No gyms available.</p>
        ) : (
          gyms.map((gym) => {
            const active = gym.id === activeGymId;
            return (
              <DropdownMenuItem
                key={gym.id}
                onClick={() => onSwitch(gym.id)}
                className="focus:bg-[#111] focus:text-white py-2.5 cursor-pointer"
              >
                <div className="flex items-center gap-2 w-full">
                  <div className="h-5 w-5 grid place-items-center shrink-0">
                    {active && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={cn("text-sm truncate", active ? "text-white font-medium" : "text-[#ccc]")}>
                      {gym.name}
                    </p>
                    <p className="text-[10px] text-[#555] font-mono">{gym.slug}</p>
                  </div>
                </div>
              </DropdownMenuItem>
            );
          })
        )}

        {platformAdmin && (
          <>
            <DropdownMenuSeparator className="bg-[#1f1f1f]" />
            <DropdownMenuItem
              onClick={() => router.push("/admin/gyms")}
              className="focus:bg-[#111] focus:text-white py-2.5 cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <div className="h-5 w-5 grid place-items-center shrink-0">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#666]" />
                </div>
                <span className="text-sm text-[#888]">Manage gyms</span>
              </div>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => router.push("/admin/gyms/new")}
              className="focus:bg-[#111] focus:text-white py-2.5 cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <div className="h-5 w-5 grid place-items-center shrink-0">
                  <Plus className="h-3.5 w-3.5 text-[#666]" />
                </div>
                <span className="text-sm text-[#888]">Create new gym</span>
              </div>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
