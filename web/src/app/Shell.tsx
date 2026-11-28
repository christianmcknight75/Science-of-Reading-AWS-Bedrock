import type { ReactNode } from "react";
import { CONTENT_LAST_UPDATED, DISCLAIMER, IS_MOCK } from "../api";
import { GroupMarker } from "../components/GroupMarker";
import { Icon } from "../components/Icon";
import { Mascot } from "../components/Mascot";
import { useGroupList } from "../lib/useGroupList";
import { useAuth } from "./auth";
import { flags } from "./flags";
import { Link, navigate, useLocation } from "./router";
import { SearchButton, SearchProvider } from "./Search";

function formatDate(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

export function Footer({ compact = false }: { compact?: boolean }) {
  return (
    <footer className={compact ? "px-4 py-3" : "px-1 py-4"}>
      <div className="flex flex-col gap-2">
        <p className="rounded-row bg-warn-bg p-3 text-sm text-warn" data-testid="disclaimer">
          <strong>Advice only.</strong> {DISCLAIMER}
        </p>
        <p className="text-sm text-muted">
          Content last updated:{" "}
          <time dateTime={CONTENT_LAST_UPDATED}>{formatDate(CONTENT_LAST_UPDATED)}</time>
        </p>
      </div>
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
  const { user, signOut } = useAuth();
  const { groups } = useGroupList();
  const at = (p: string) => (p === "/" ? path === "/" : path === p || path.startsWith(`${p}/`));
  return (
    <nav
      aria-label="Main"
      className="no-print flex flex-col gap-5 rounded-[26px] bg-surface px-3 py-5 md:sticky md:top-[14px] md:max-h-[calc(100vh-28px)] md:w-[250px] md:shrink-0 md:self-start md:overflow-y-auto"
    >
      <Link to="/" className="flex min-h-target items-center gap-2.5 px-1.5 text-ink">
        <Mascot size={38} bob={false} testId="mascot-logo" />
        <span className="flex flex-col leading-tight">
          <span className="font-heading text-lg font-extrabold tracking-[-0.02em]">
            Reading Helper
          </span>
          <span className="text-xs text-muted">K–3 reading</span>
        </span>
      </Link>
      <div className="flex flex-col gap-0.5">
        <NavItem to="/" active={at("/")} icon="home">
          Home
        </NavItem>
        <NavItem to="/ask" active={at("/ask")} icon="chat">
          Ask the research
        </NavItem>
        <NavItem to="/plans" active={at("/plans")} icon="doc">
          Lesson plans
        </NavItem>
        <NavItem to="/teaching/story" active={at("/teaching/story")} icon="book">
          Stories
        </NavItem>
        <NavItem to="/teaching/stuck" active={at("/teaching/stuck")} icon="help">
          Why is a kid stuck?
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
            to="/groups"
            className="inline-flex min-h-target items-center text-[13px] font-semibold text-muted hover:text-primary"
          >
            My groups
          </Link>
          <Link
            to="/groups/new"
            aria-label="New group"
            className="inline-flex min-h-target min-w-target items-center justify-center rounded-tile bg-tint text-primary"
          >
            <Icon name="plus" className="h-4 w-4" />
          </Link>
        </div>
        <ul aria-label="My groups" className="flex flex-col gap-0.5">
          {(groups ?? []).map((g) => (
            <li key={g.id}>
              <Link
                to={`/groups/${g.id}`}
                aria-current={at(`/groups/${g.id}`) ? "page" : undefined}
                className={`${itemBase} ${at(`/groups/${g.id}`) ? "bg-tint" : "hover:bg-tint"}`}
              >
                <GroupMarker color={g.color} />
                <span className="flex-1 truncate">{g.name}</span>
                <span className="text-xs text-muted">
                  {g.grade === "K" ? "K" : `Gr ${g.grade}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="pl-3 text-[13px] font-semibold text-muted">Learn</span>
        <NavItem to="/training" active={at("/training")}>
          My training
        </NavItem>
        <NavItem to="/library" active={at("/library")}>
          Research library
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
      {user && (
        <button
          type="button"
          onClick={async () => {
            await signOut();
            navigate("/signin", { signedout: "1" });
          }}
          className="inline-flex min-h-target items-center justify-center rounded-row text-sm font-semibold text-ink-soft hover:bg-tint"
        >
          Sign out
        </button>
      )}
    </nav>
  );
}

/** The row above a page banner: the page's back link or title on the left, search and sign out on the right. */
export function TopBar({ children }: { children?: ReactNode }) {
  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">{children}</div>
      <div className="flex items-center gap-2">
        <SearchButton />
      </div>
    </div>
  );
}

export function Shell({
  children,
  board = false,
  bare = false,
}: {
  children: ReactNode;
  board?: boolean;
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
        <Footer compact />
      </div>
    );
  if (bare)
    return (
      <div className="flex min-h-screen flex-col">
        {skip}
        <header className="flex items-center gap-2.5 px-5 py-4">
          <Link to="/" className="flex min-h-target items-center gap-2.5">
            <Mascot size={38} bob={false} testId="mascot-logo" />
            <span className="font-heading text-lg font-extrabold tracking-[-0.02em]">
              Reading Helper
            </span>
          </Link>
        </header>
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-5xl flex-1 px-4 py-4 outline-none sm:px-6"
        >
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
            {IS_MOCK && (
              <p
                role="note"
                className="no-print rounded-row bg-butter px-4 py-2 text-center text-sm font-semibold text-ink"
              >
                Example mode: everything here is sample content so you can try the screens. It is
                not a real answer from the research.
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
