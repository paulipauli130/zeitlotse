import { useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => { window.removeEventListener("online", callback); window.removeEventListener("offline", callback); };
}

/** The server cannot know the network state; it renders "online" and the browser corrects it after hydration. */
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
