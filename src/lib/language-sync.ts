/**
 * Keeps profiles.language in step with the app language, so server-side
 * pushes (e.g. minyan reminders) are sent in the user's language.
 *
 * Writes on sign-in / session restore and whenever the language changes.
 * The own-row UPDATE policy on profiles allows this. Failures are silent:
 * the column is only a hint for server-side copy.
 */
import i18n from "@/i18n";
import { supabase } from "@/integrations/supabase/client";

let lastSynced: string | null = null;

async function syncLanguage(userId: string | null | undefined, lng: string | undefined) {
  if (!userId || !lng) return;
  const code = lng.split("-")[0];
  const key = `${userId}:${code}`;
  if (key === lastSynced) return;
  lastSynced = key;
  try {
    const { error } = await supabase.from("profiles").update({ language: code }).eq("id", userId);
    if (error) lastSynced = null;
  } catch {
    lastSynced = null;
  }
}

/** Starts the sync; returns a cleanup function. Safe to call once from the root layout. */
export function startLanguageSync(): () => void {
  let userId: string | null = null;

  const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
    userId = session?.user?.id ?? null;
    if (!userId) {
      lastSynced = null;
      return;
    }
    if (event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "USER_UPDATED") {
      // Deferred: calling supabase from inside the auth callback can deadlock
      // on the auth lock (supabase-js guidance).
      const uid = userId;
      setTimeout(() => void syncLanguage(uid, i18n.language), 0);
    }
  });

  const onChange = (lng: string) => void syncLanguage(userId, lng);
  i18n.on("languageChanged", onChange);

  return () => {
    sub.subscription.unsubscribe();
    i18n.off("languageChanged", onChange);
  };
}
