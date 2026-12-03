import { useEffect, useState } from "react";
import { getResearchUpdated } from "../api";

function formatDate(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

/** Date of the newest approved source, from the API. null (or a failed call) hides the date. */
export function useResearchUpdated(): string | null {
  const [date, setDate] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    getResearchUpdated().then(
      (d) => live && setDate(d),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  return date;
}

/** "Library last updated <date>". Shown on the Research library page and in "How we made this answer". */
export function LibraryUpdated({ prefix = "Library last updated" }: { prefix?: string }) {
  const updated = useResearchUpdated();
  if (!updated) return null;
  return (
    <span data-testid="research-updated">
      {prefix} <time dateTime={updated}>{formatDate(updated)}</time>
    </span>
  );
}
