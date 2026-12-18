"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import { getMessageAlerts, type MessageAlertsResult } from "@/app/(dashboard)/messages/actions";

/**
 * Polls the unread-message summary for the active gym and shares it with the
 * topbar bell and the sidebar badge via context.
 *
 * Polling (not realtime) is deliberate: the messaging tables have no RLS
 * SELECT policies, so postgres_changes events would never reach client
 * subscribers — and writing those policies is delicate security work that
 * deserves its own pass. A 20-second poll is free, has zero new attack
 * surface, and is indistinguishable from instant for a front-desk bell.
 */

const EMPTY: MessageAlertsResult = { totalUnread: 0, threads: [] };

const MessageAlertsContext = createContext<MessageAlertsResult>(EMPTY);

export function useMessageAlerts(): MessageAlertsResult {
  return useContext(MessageAlertsContext);
}

const POLL_MS = 20_000;

export function MessageAlertsProvider({
  gymId,
  children,
}: {
  gymId: string;
  children: ReactNode;
}) {
  const [alerts, setAlerts] = useState<MessageAlertsResult>(EMPTY);

  const refresh = useCallback(async () => {
    try {
      const r = await getMessageAlerts(gymId);
      setAlerts(r);
    } catch {
      // Polling failures are silent — the last known state stays on screen.
    }
  }, [gymId]);

  useEffect(() => {
    setAlerts(EMPTY);
    refresh();
    const id = setInterval(refresh, POLL_MS);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  return (
    <MessageAlertsContext.Provider value={alerts}>
      {children}
    </MessageAlertsContext.Provider>
  );
}
