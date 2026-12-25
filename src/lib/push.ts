/** Push messages of this browser. On iPhones they exist only in the app on the home screen. */
export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  return await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;
}

const decode = (base64url: string) => Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));

/** Has to be called directly by a click, otherwise browsers do not ask for the permission. */
export async function subscribeToPush(publicKey: string): Promise<{ endpoint: string; p256dh: string; auth: string }> {
  if (await Notification.requestPermission() !== "granted") throw new Error("Mitteilungen sind für Zeitlotse nicht erlaubt. Erlaube sie in den Einstellungen deines Geräts oder Browsers.");
  // A leftover subscription may belong to other server keys and would block a new one.
  await (await currentPushSubscription())?.unsubscribe();
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decode(publicKey) })
    .catch(() => { throw new Error("Dieser Browser konnte sich nicht bei seinem Push-Dienst anmelden. Versuche es später erneut."); });
  const { endpoint, keys } = subscription.toJSON();
  return { endpoint: endpoint!, p256dh: keys!.p256dh, auth: keys!.auth };
}
