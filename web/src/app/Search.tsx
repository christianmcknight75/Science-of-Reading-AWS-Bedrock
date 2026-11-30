import * as Dialog from "@radix-ui/react-dialog";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { listGroups, listPlans, type Group, type PlanSummary } from "../api";
import { Icon } from "../components/Icon";
import { GroupMarker } from "../components/GroupMarker";
import { Link, navigate } from "./router";

// The ⌘K / Ctrl+K "Find a plan, story or answer…" box: groups, saved plans and the main pages.
const Ctx = createContext<(open: boolean) => void>(() => undefined);
export const useSearch = () => useContext(Ctx);

const PAGES = [
  { label: "Ask the research", to: "/ask" },
  { label: "Lesson plans", to: "/plans" },
  { label: "Make a story", to: "/teaching/story" },
  { label: "Why is a kid stuck?", to: "/teaching/stuck" },
  { label: "My classes", to: "/classes" },
  { label: "My training", to: "/training" },
  { label: "Research library", to: "/library" },
];

export function SearchProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <Ctx.Provider value={setOpen}>
      {children}
      <SearchDialog key={String(open)} open={open} onOpenChange={setOpen} />
    </Ctx.Provider>
  );
}

function SearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [q, setQ] = useState("");
  const [groups, setGroups] = useState<Group[]>([]);
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  useEffect(() => {
    if (!open) return;
    listGroups().then(setGroups, () => setGroups([]));
    listPlans().then(setPlans, () => setPlans([]));
  }, [open]);
  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    const hit = (s: string) => !t || s.toLowerCase().includes(t);
    return [
      ...groups
        .filter((g) => hit(g.name))
        .map((g) => ({
          key: `g${g.id}`,
          label: g.name,
          hint: `Group, grade ${g.grade}`,
          to: `/classes/${g.id}`,
          group: g,
        })),
      ...plans
        .filter((p) => hit(p.title))
        .map((p) => ({
          key: `p${p.id}`,
          label: p.title,
          hint: "Lesson plan",
          to: `/plans/${p.id}`,
          group: undefined,
        })),
      ...PAGES.filter((p) => hit(p.label)).map((p) => ({
        key: p.to,
        label: p.label,
        hint: "Page",
        to: p.to,
        group: undefined,
      })),
    ];
  }, [q, groups, plans]);
  const go = (to: string) => {
    onOpenChange(false);
    navigate(to);
  };
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="rh-overlay no-print fixed inset-0 z-40 bg-ink/40" />
        <Dialog.Content
          className="rh-rise fixed left-1/2 top-[12vh] z-50 w-[min(92vw,34rem)] -translate-x-1/2 rounded-card bg-surface p-4 shadow-float"
          aria-describedby={undefined}
        >
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          <label htmlFor="rh-search" className="sr-only">
            Find a plan, story or answer
          </label>
          <input
            id="rh-search"
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results[0]) go(results[0].to);
            }}
            placeholder="Find a plan, story or answer…"
            className="min-h-target w-full rounded-row bg-bg px-4 text-base shadow-[inset_0_0_0_1px_var(--color-control-border)]"
          />
          <ul className="mt-3 max-h-[50vh] overflow-auto" aria-label="Results">
            {results.length === 0 && (
              <li className="px-3 py-3 text-muted">
                Nothing matches. Try a group name or a skill.
              </li>
            )}
            {results.map((r) => (
              <li key={r.key}>
                <Link
                  to={r.to}
                  onClick={() => onOpenChange(false)}
                  className="flex min-h-target items-center gap-3 rounded-row px-3 hover:bg-tint"
                >
                  {r.group ? (
                    <GroupMarker color={r.group.color} />
                  ) : (
                    <Icon name="search" className="h-4 w-4 text-muted" />
                  )}
                  <span className="flex-1 font-semibold">{r.label}</span>
                  <span className="text-sm text-muted">{r.hint}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** The search button in the top bar. */
export function SearchButton() {
  const open = useSearch();
  const mac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);
  return (
    <button
      type="button"
      onClick={() => open(true)}
      className="rh-card inline-flex min-h-target items-center gap-3 rounded-row bg-surface px-4 text-sm text-muted"
    >
      <Icon name="search" className="h-4 w-4" />
      <span className="hidden sm:inline">Find a plan, story or answer…</span>
      <span className="sm:hidden">Search</span>
      <kbd className="hidden rounded-md bg-tint-2 px-1.5 py-0.5 text-[11px] font-semibold text-ink-soft sm:inline">
        {mac ? "⌘ K" : "Ctrl K"}
      </kbd>
    </button>
  );
}
