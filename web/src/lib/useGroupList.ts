import { useCallback, useEffect, useState } from "react";
import { listGroups, type Group } from "../api";

// One shared list of the teacher's groups for the sidebar and screens. Anything that changes a
// group calls `groupsChanged()` and every listener reloads.
const EVENT = "rh-groups-changed";
export const groupsChanged = () => window.dispatchEvent(new Event(EVENT));

export function useGroupList() {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(() => {
    listGroups().then(
      (g) => {
        setGroups(g);
        setError(false);
      },
      () => setError(true),
    );
  }, []);
  useEffect(() => {
    load();
    window.addEventListener(EVENT, load);
    return () => window.removeEventListener(EVENT, load);
  }, [load]);
  return { groups, error, reload: load };
}
