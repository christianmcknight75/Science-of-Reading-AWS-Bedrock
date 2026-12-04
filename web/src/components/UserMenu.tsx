import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useAuth } from "../app/auth";
import { useHelper } from "../app/helper";
import { Link, navigate } from "../app/router";
import { useSettings } from "../app/settings";
import { Icon } from "./Icon";
import { Mascot } from "./Mascot";

const SIZES = [
  ["normal", "A-", "smaller text"],
  ["large", "A", "bigger text"],
  ["xl", "A+", "biggest text"],
] as const;

function Row({
  label,
  icon,
  children,
}: {
  label: string;
  icon: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-target items-center justify-between gap-3">
      <span className="flex items-center gap-2.5 text-[15px]">
        <Icon name={icon} className="h-4 w-4 text-muted" />
        {label}
      </span>
      {children}
    </div>
  );
}

function Toggle({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`inline-flex min-h-target min-w-[64px] items-center justify-center rounded-full px-3 text-sm font-bold ${
        on
          ? "bg-tint text-info shadow-[inset_0_0_0_2px_var(--color-primary)]"
          : "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-control-border)]"
      }`}
    >
      {on ? "On" : "Off"}
    </button>
  );
}

/** The person at the top right: your helper, display choices, grades and school, sign out. */
export function UserMenu() {
  const { user, signOut } = useAuth();
  const { name, server, voice, update } = useHelper();
  const { settings, set } = useSettings();
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState("");
  const [renameError, setRenameError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  if (!user) return null;
  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="user-menu"
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-target items-center gap-2.5 rounded-row px-2 text-left hover:bg-tint"
      >
        <span
          aria-hidden="true"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-tint-2 text-xs font-extrabold text-info"
        >
          {initials}
        </span>
        <span className="sr-only leading-tight sm:not-sr-only sm:block">
          <span className="block text-sm font-bold">{user.name}</span>
          <span className="block text-xs text-muted">{user.district}</span>
        </span>
        <Icon name="down" className="h-4 w-4" />
      </button>
      {open && (
        <div
          id="user-menu"
          role="region"
          aria-label="Your settings"
          className="absolute right-0 z-30 mt-2 w-[min(340px,calc(100vw-28px))] rounded-card bg-surface p-4 shadow-float"
        >
          <p className="text-xs font-bold uppercase tracking-wide text-muted">Your assistant</p>
          <div className="mt-2 flex items-center gap-3 rounded-row bg-bg p-3">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-sky">
              <Mascot size={34} bob={false} testId="mascot-menu" />
            </span>
            <span className="flex-1 leading-tight">
              <span className="block text-xs text-muted">Name</span>
              <span className="block font-bold" data-testid="helper-name">
                {name}
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                setNewName(name);
                setRenameError("");
                setOpen(false);
                setRenaming(true);
              }}
              className="inline-flex min-h-target items-center text-sm font-semibold text-primary underline"
            >
              Rename
            </button>
          </div>
          <p className="mt-3 text-xs font-bold uppercase tracking-wide text-muted">
            Reading and display
          </p>
          <Row label="Text size" icon="sliders">
            <div role="group" aria-label="Text size" className="flex gap-1">
              {SIZES.map(([v, t, label]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={settings.textSize === v}
                  onClick={() => set("textSize", v)}
                  className={`min-h-target min-w-target rounded-tile text-sm font-bold ${
                    settings.textSize === v
                      ? "bg-ink text-white"
                      : "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-control-border)]"
                  }`}
                >
                  {t}
                  <span className="sr-only"> {label}</span>
                </button>
              ))}
            </div>
          </Row>
          <Row label="Read aloud" icon="speaker">
            <Toggle
              label="Read aloud"
              on={settings.readAloud}
              onChange={(v) => set("readAloud", v)}
            />
          </Row>
          {voice && (
            <Row label="Talk instead of typing" icon="chat">
              <Toggle
                label="Talk instead of typing"
                on={!!server?.voice_input}
                onChange={(v) => void update({ voice_input: v })}
              />
            </Row>
          )}
          <Row label="High contrast" icon="info">
            <Toggle
              label="High contrast"
              on={settings.contrast === "high"}
              onChange={(v) => set("contrast", v ? "high" : "standard")}
            />
          </Row>
          <Row label="Language" icon="board">
            <span className="text-sm font-bold text-primary">English</span>
          </Row>
          <div className="mt-2 flex flex-col border-t border-line pt-2">
            <Link
              to="/settings"
              onClick={() => setOpen(false)}
              className="inline-flex min-h-target items-center gap-2.5 text-[15px]"
            >
              <Icon name="sliders" className="h-4 w-4 text-muted" />
              Accessibility: text size, fonts, contrast, motion
            </Link>
            <Link
              to="/setup"
              onClick={() => setOpen(false)}
              className="inline-flex min-h-target items-center gap-2.5 text-[15px]"
            >
              <Icon name="home" className="h-4 w-4 text-muted" />
              Grades and your helper
            </Link>
            <Link
              to="/activity"
              onClick={() => setOpen(false)}
              className="inline-flex min-h-target items-center gap-2.5 text-[15px]"
            >
              <Icon name="spark" className="h-4 w-4 text-muted" />
              Your activity
            </Link>
            <button
              type="button"
              onClick={async () => {
                setOpen(false);
                await signOut();
                navigate("/signin", { signedout: "1" });
              }}
              className="inline-flex min-h-target items-center gap-2.5 text-left text-[15px]"
            >
              <Icon name="left" className="h-4 w-4 text-muted" />
              Sign out
            </button>
          </div>
          <p className="mt-1 text-xs text-muted">
            Your settings stay on your account. No student information is stored anywhere in this
            tool.
          </p>
        </div>
      )}
      <Dialog.Root open={renaming} onOpenChange={setRenaming}>
        <Dialog.Portal>
          <Dialog.Overlay className="rh-overlay no-print fixed inset-0 z-40 bg-ink/40" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(90vw,480px)] -translate-x-1/2 -translate-y-1/2 rounded-card bg-surface p-6 shadow-xl">
            <Dialog.Title className="font-heading text-xl font-bold">
              Rename your helper
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-muted">
              Choose a name for your reading helper.
            </Dialog.Description>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await update({ helper_name: newName.trim() });
                  setRenaming(false);
                } catch {
                  setRenameError("Could not save the name. Please try again.");
                }
              }}
              className="mt-4 flex flex-col gap-3"
            >
              <label htmlFor="rename-helper" className="font-semibold">
                Helper name
              </label>
              <input
                id="rename-helper"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={20}
                required
                className="min-h-target rounded-row border border-control bg-surface px-3"
              />
              {renameError && (
                <p role="alert" className="text-danger">
                  {renameError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Dialog.Close asChild>
                  <button type="button" className="min-h-target rounded-row px-4">
                    Cancel
                  </button>
                </Dialog.Close>
                <button
                  type="submit"
                  disabled={!newName.trim()}
                  className="min-h-target rounded-row bg-ink px-4 font-semibold text-white"
                >
                  Save name
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
