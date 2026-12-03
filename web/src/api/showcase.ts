import { createClient } from "@supabase/supabase-js";
import { clearToken, setToken } from "./session";

export const SHOWCASE = import.meta.env.VITE_AUTH_MODE === "supabase";

const STORAGE_KEY = "rh-showcase-session";

function connect() {
  if (import.meta.env.VITE_API_MODE !== "real") {
    throw new Error("The showcase requires real API mode.");
  }
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  if (
    !url ||
    !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) ||
    !key?.startsWith("sb_publishable_")
  ) {
    throw new Error("Configure the showcase Supabase project and publishable key.");
  }
  const client = createClient(url, key, {
    auth: {
      storage: window.sessionStorage,
      storageKey: STORAGE_KEY,
      detectSessionInUrl: false,
    },
  });
  client.auth.onAuthStateChange((_event, session) => {
    if (session) setToken(session.access_token);
    else clearToken();
  });
  return client;
}

export const showcaseAuth = SHOWCASE ? connect().auth : null;

export async function clearShowcaseSession(scope: "local" | "global" = "local") {
  if (!showcaseAuth) return;
  try {
    await showcaseAuth.signOut({ scope });
  } finally {
    window.sessionStorage.removeItem(STORAGE_KEY);
    clearToken();
  }
}
