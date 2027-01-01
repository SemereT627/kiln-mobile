import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { syncInBackground } from "@/lib/sync";
import { useAuth } from "@/context/auth-context";

/** How often to retry orders the server could not take yet. */
const RETRY_MS = 60_000;

/** Triggers the sync engine on reconnect, on app foreground, and every minute
 * in between (a sync with nothing queued makes no request). */
export function useAutoSync() {
  const { user } = useAuth();
  const wasOffline = useRef(false);

  useEffect(() => {
    if (!user) return;

    const unsubscribeNet = NetInfo.addEventListener((state) => {
      const isOnline = !!state.isConnected && state.isInternetReachable !== false;
      if (isOnline && wasOffline.current) {
        syncInBackground({ back: true });
      }
      wasOffline.current = !isOnline;
    });

    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        syncInBackground({ back: true });
      }
    });

    // Fire once on mount too (covers "already online when the screen opens").
    syncInBackground({ back: false });

    const retry = setInterval(() => syncInBackground({ back: false }), RETRY_MS);

    return () => {
      clearInterval(retry);
      unsubscribeNet();
      appStateSub.remove();
    };
  }, [user]);
}
