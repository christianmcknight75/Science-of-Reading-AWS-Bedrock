import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { Group } from "../api";
import { useGroupList } from "./useGroupList";

// "Answers, plans and activities are written for whichever class is set here."
// The choice stays on this device. It is only a class (a set of kids), never a child.
const KEY = "rh-current-class";

interface Ctx {
  classes: Group[] | null;
  current: Group | null;
  setCurrent: (id: number) => void;
}
const C = createContext<Ctx>({ classes: null, current: null, setCurrent: () => undefined });

export function CurrentClassProvider({ children }: { children: ReactNode }) {
  const { groups } = useGroupList();
  const [id, setId] = useState<number | null>(() => {
    try {
      const raw = window.localStorage.getItem(KEY);
      return raw ? Number(raw) : null;
    } catch {
      return null;
    }
  });
  const setCurrent = useCallback((next: number) => {
    setId(next);
    try {
      window.localStorage.setItem(KEY, String(next));
    } catch {
      /* ignore */
    }
  }, []);
  const value = useMemo<Ctx>(() => {
    const current = groups?.find((g) => g.id === id) ?? groups?.[0] ?? null;
    return { classes: groups, current, setCurrent };
  }, [groups, id, setCurrent]);
  return <C.Provider value={value}>{children}</C.Provider>;
}
export const useCurrentClass = () => useContext(C);

/** "Grade 2" or "Kindergarten" */
export const gradeName = (g: string) => (g === "K" ? "Kindergarten" : `Grade ${g}`);
