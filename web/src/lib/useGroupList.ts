import { useCallback, useEffect, useState } from "react";
import { listGroups, type Group } from "../api";
import { useAuth } from "../app/auth";

// One shared list of the teacher's groups for the sidebar and screens. Anything that changes a
// group calls `groupsChanged()` and every listener reloads. The list belongs to the signed-in
// teacher: it loads when someone signs in (the app starts signed out, so a load at start-up would
// be refused) and is dropped when they sign out.
const EVENT = "rh-groups-changed";
export const groupsChanged = () => window.dispatchEvent(new Event(EVENT));

interface Loaded {
  uid: string | null;
  groups: Group[] | null;
  error: boolean;
}

export function useGroupList() {
  const { user } = useAuth();
  const uid = user ? String(user.user_id) : null;
  const [state, setState] = useState<Loaded>({ uid: null, groups: null, error: false });
  const load = useCallback(() => {
    if (!uid) return;
    listGroups().then(
      (groups) => setState({ uid, groups, error: false }),
      () => setState((s) => ({ uid, groups: s.uid === uid ? s.groups : null, error: true })),
    );
  }, [uid]);
  useEffect(() => {
    load();
    window.addEventListener(EVENT, load);
    return () => window.removeEventListener(EVENT, load);
  }, [load]);
  const mine = state.uid === uid; // never show the previous teacher's classes
  return { groups: mine ? state.groups : null, error: mine && state.error, reload: load };
}
