/** Called once by Next.js when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    const { startNotificationWorker } = await import("@/server/notification-worker");
    startNotificationWorker();
  }
}
