import { useEffect, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { DISCLAIMER, IS_MOCK, deleteGroup, type Group } from "../api";
import { apiMessage } from "../lib/apiMessage";
import { GroupMarker } from "../components/GroupMarker";
import { Icon } from "../components/Icon";
import { Logo } from "../components/Logo";
import { groupsChanged, useGroupList } from "../lib/useGroupList";
import { useAuth } from "./auth";
import { flags } from "./flags";
import { Link, navigate, useLocation } from "./router";
import { SearchButton, SearchProvider } from "./Search";
import { ClassSwitcher } from "../components/ClassSwitcher";
import { UserMenu } from "../components/UserMenu";
import { useCurrentClass } from "../lib/currentClass";

function OfflineBanner() {
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  if (!offline) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print flex items-center gap-2 rounded-row bg-warn-bg px-4 py-2 text-sm font-semibold text-warn"
    >
      <Icon name="alert" className="h-4 w-4 shrink-0" />
      No internet connection. Your question is saved — you can try again when you're back online.
    </div>
  );
}

export function Footer({ compact = false }: { compact?: boolean }) {
  return (
    <footer className={`${compact ? "px-4 py-3" : "px-1 py-4"} text-sm text-muted`}>
      <p data-testid="disclaimer">{DISCLAIMER}</p>
    </footer>
  );
}

const itemBase = "flex min-h-target items-center gap-3 rounded-row px-3 text-[15px] font-medium";

function NavItem({
  to,
  active,
  icon,
  children,
}: {
  to: string;
  active: boolean;
  icon?: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      aria-current={active ? "page" : undefined}
      className={`${itemBase} ${active ? "bg-ink text-white shadow-[0_10px_22px_-12px_rgba(11,16,51,.7)]" : "text-ink-soft hover:bg-tint"}`}
    >
      {icon && <Icon name={icon} className={`h-[18px] w-[18px] ${active ? "text-butter" : ""}`} />}
      {children}
    </Link>
  );
}

function Sidebar() {
  const { path } = useLocation();
  const { user } = useAuth();
  const { groups } = useGroupList();
  const { current, setCurrent } = useCurrentClass();
  const [removing, setRemoving] = useState<Group | null>(null);
  const [removeError, setRemoveError] = useState("");
  const [busy, setBusy] = useState(false);
  async function removeClass() {
    if (!removing) return;
    setBusy(true);
    setRemoveError("");
    try {
      await deleteGroup(removing.id);
      const next = groups?.find((g) => g.id !== removing.id);
      if (current?.id === removing.id && next) setCurrent(next.id);
      if (at(`/classes/${removing.id}`)) navigate(next ? `/classes/${next.id}` : "/");
      groupsChanged();
      setRemoving(null);
    } catch (err) {
      setRemoveError(apiMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const at = (p: string) => (p === "/" ? path === "/" : path === p || path.startsWith(`${p}/`));
  return (
    <nav
      aria-label="Main"
      className="no-print flex flex-col gap-5 rounded-[26px] bg-surface px-3 py-5 md:sticky md:top-[14px] md:max-h-[calc(100vh-28px)] md:w-[250px] md:shrink-0 md:self-start md:overflow-y-auto"
    >
      <Link to="/" className="flex min-h-target items-center gap-2.5 px-1.5 text-ink">
        <Logo size={38} />
        <span className="flex flex-col leading-tight">
          <span className="font-heading text-lg font-extrabold tracking-[-0.02em]">
            Reading Helper
          </span>
          <span className="text-xs text-muted">Grades K–3</span>
        </span>
      </Link>
      <div className="flex flex-col gap-0.5">
        <NavItem to="/ask" active={at("/ask")} icon="chat">
          Ask a question
        </NavItem>
        <NavItem to="/plans" active={at("/plans")} icon="doc">
          Lesson plans
        </NavItem>
        <NavItem to="/activities" active={at("/activities")} icon="book">
          Classroom activities
        </NavItem>
        <NavItem to="/behaviors" active={at("/behaviors") || at("/teaching/stuck")} icon="help">
          Reading behaviors
        </NavItem>
        {flags.behavior && (
          <NavItem to="/behavior" active={at("/behavior")}>
            Behavior
          </NavItem>
        )}
      </div>
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center justify-between pl-3 pr-1">
          <Link
            to="/classes"
            className="inline-flex min-h-target items-center text-[13px] font-semibold text-muted hover:text-primary"
          >
            My classes
          </Link>
          <Link
            to="/classes/new"
            aria-label="New class"
            className="inline-flex min-h-target min-w-target items-center justify-center rounded-tile bg-tint text-primary"
          >
            <Icon name="plus" className="h-4 w-4" />
          </Link>
        </div>
        <ul aria-label="My classes" className="flex flex-col gap-0.5">
          {(groups ?? []).map((g) => (
            <li key={g.id} className="group flex min-w-0 items-center rounded-row hover:bg-tint">
              <Link
                to={`/classes/${g.id}`}
                onClick={() => setCurrent(g.id)}
                aria-current={at(`/classes/${g.id}`) ? "page" : undefined}
                className={`${itemBase} min-w-0 flex-1 ${at(`/classes/${g.id}`) || (current?.id === g.id && path === "/") ? "bg-tint" : "hover:bg-tint"}`}
              >
                <GroupMarker color={g.color} />
                <span className="flex-1 truncate">{g.name}</span>
              </Link>
              <button
                type="button"
                aria-label={`Remove class ${g.name}`}
                onClick={() => {
                  setRemoveError("");
                  setRemoving(g);
                }}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-row text-xl text-muted hover:bg-tint-2 focus:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:focus:opacity-100"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <Dialog.Root
          open={removing !== null}
          onOpenChange={(open) => {
            if (!open && !busy) setRemoving(null);
          }}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="rh-overlay no-print fixed inset-0 z-40 bg-ink/40" />
            <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(90vw,480px)] -translate-x-1/2 -translate-y-1/2 rounded-card bg-surface p-6 shadow-xl">
              <Dialog.Title className="font-heading text-xl font-bold">
                Remove {removing?.name}?
              </Dialog.Title>
              <Dialog.Description className="mt-3 text-muted">
                This removes the class, its skill list, and its class history and notes. Saved
                plans and answers stay in your library.
              </Dialog.Description>
              {removeError && (
                <p role="alert" className="mt-3 text-warn">
                  {removeError}
                </p>
              )}
              <div className="mt-6 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setRemoving(null)}
                  className="min-h-target rounded-row px-4 font-semibold hover:bg-tint"
                >
                  Keep it
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={removeClass}
                  className="min-h-target rounded-row bg-ink px-4 font-semibold text-white"
                >
                  Remove class
                </button>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
      <div className="flex flex-col gap-0.5">
        <NavItem to="/learning" active={at("/learning") || at("/training")} icon="folder">
          My learning
        </NavItem>
        {user?.role === "admin" && (
          <NavItem to="/admin" active={at("/admin")}>
            Admin
          </NavItem>
        )}
      </div>
      <Link
        to="/settings"
        aria-current={at("/settings") ? "page" : undefined}
        className="mt-auto flex flex-col gap-1 rounded-[18px] bg-tint-2 p-3.5 hover:bg-tint"
      >
        <strong className="text-[13px]">Text size &amp; read aloud</strong>
        <span className="text-xs text-muted">
          Make everything bigger, or have answers read to you.
        </span>
      </Link>
    </nav>
  );
}

/** The row above a page banner: the page's back link or title on the left, search and sign out on the right. */
export function TopBar({ children }: { children?: ReactNode }) {
  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">{children}</div>
      <div className="flex flex-wrap items-center gap-2">
        <ClassSwitcher />
        <SearchButton />
        <UserMenu />
      </div>
    </div>
  );
}

export function Shell({
  children,
  board = false,
  dark = false,
  bare = false,
}: {
  children: ReactNode;
  board?: boolean;
  /** the projector board: its own dark page with its own disclaimer line */
  dark?: boolean;
  /** public pages (sign in etc.): logo only, no navigation */
  bare?: boolean;
}) {
  const skip = (
    <a
      href="#main"
      className="skip-link"
      onClick={(e) => {
        e.preventDefault();
        document.getElementById("main")?.focus();
      }}
    >
      Skip to main content
    </a>
  );
  if (board)
    return (
      <div className="flex min-h-screen flex-col">
        {skip}
        <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
          {children}
        </main>
        {!dark && <Footer compact />}
      </div>
    );
  if (bare)
    return (
      <div className="flex min-h-screen flex-col">
        {skip}
        <main id="main" tabIndex={-1} className="flex w-full flex-1 flex-col outline-none">
          {children}
        </main>
        <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
          <Footer />
        </div>
      </div>
    );
  return (
    <SearchProvider>
      {skip}
      <div className="flex min-h-screen flex-col gap-[14px] p-[14px] md:flex-row">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <main
            id="main"
            tabIndex={-1}
            className="mx-auto flex w-full max-w-[1180px] flex-1 flex-col gap-[14px] outline-none"
          >
            <OfflineBanner />
            {IS_MOCK && (
              <p
                role="note"
                className="no-print rounded-row bg-butter px-4 py-2 text-center text-sm font-semibold text-ink"
              >
                Sample content: these answers and plans are examples so you can try the screens.
                They are not real answers from the research.
              </p>
            )}
            {children}
          </main>
          <div className="mx-auto w-full max-w-[1180px]">
            <Footer />
          </div>
        </div>
      </div>
    </SearchProvider>
  );
}
