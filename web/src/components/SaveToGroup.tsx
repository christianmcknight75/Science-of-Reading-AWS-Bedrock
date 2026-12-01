import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState } from "react";
import { addGroupItem, listGroups, saveItem, type Group } from "../api";
import { groupsChanged } from "../lib/useGroupList";
import { GroupMarker } from "./GroupMarker";
import { Button, ErrorMessage } from "./ui";

/** "Save to a class": keeps a story or an answer in a group folder. Nothing here names a child. */
export function SaveToGroup({
  kind,
  title,
  payload,
  defaultGroupId,
  label = "Save to a class",
  variant = "secondary",
}: {
  kind: "story" | "answer";
  title: string;
  payload: unknown;
  defaultGroupId?: number;
  label?: string;
  variant?: "secondary" | "primary" | "butter";
}) {
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [gid, setGid] = useState<number | null>(defaultGroupId ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    listGroups().then(
      (g) => {
        setGroups(g);
        setGid((cur) => cur ?? g[0]?.id ?? null);
      },
      () => setError("We could not load your classes. Please try again."),
    );
  }, [open]);
  async function save() {
    if (gid == null) return;
    setBusy(true);
    setError(null);
    try {
      const item = await saveItem({ kind, title, payload });
      await addGroupItem(gid, { item_type: kind, item_id: item.id });
      setDone(groups?.find((g) => g.id === gid)?.name ?? "your class");
      groupsChanged();
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "We could not save that. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger asChild>
          <Button variant={variant} icon="folder" className="no-print">
            {label}
          </Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="rh-overlay no-print fixed inset-0 z-40 bg-ink/40" />
          <Dialog.Content
            className="rh-rise no-print fixed left-1/2 top-[16vh] z-50 w-[min(92vw,28rem)] -translate-x-1/2 rounded-card bg-surface p-6 shadow-float"
            aria-describedby="save-help"
          >
            <Dialog.Title className="font-heading text-xl font-bold">Save to a class</Dialog.Title>
            <p id="save-help" className="mt-1 text-sm text-muted">
              It goes in the group&apos;s folder so you can find it with the group&apos;s other
              work.
            </p>
            {groups && groups.length === 0 ? (
              <p className="mt-4">
                You have no classes yet. Make one from <strong>My classes</strong> first.
              </p>
            ) : (
              <div className="mt-4">
                <label htmlFor="save-group" className="block text-sm font-semibold">
                  Which class?
                </label>
                <select
                  id="save-group"
                  value={gid ?? ""}
                  onChange={(e) => setGid(Number(e.target.value))}
                  className="mt-1 min-h-target w-full rounded-row bg-surface px-3 shadow-[inset_0_0_0_1px_var(--color-control-border)]"
                >
                  {(groups ?? []).map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}, {g.grade === "K" ? "kindergarten" : `grade ${g.grade}`}
                    </option>
                  ))}
                </select>
                <p className="mt-2 flex items-center gap-2 text-sm text-muted">
                  {groups?.find((g) => g.id === gid) && (
                    <GroupMarker color={groups.find((g) => g.id === gid)!.color} />
                  )}
                  Group names describe sets of kids, never a child.
                </p>
              </div>
            )}
            {error && (
              <div className="mt-3">
                <ErrorMessage>{error}</ErrorMessage>
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <Dialog.Close asChild>
                <Button>Cancel</Button>
              </Dialog.Close>
              <Button variant="primary" onClick={save} disabled={busy || gid == null}>
                {busy ? "Saving…" : "Save"}
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <span role="status" className="text-sm font-semibold">
        {done ? `Saved to ${done}.` : ""}
      </span>
    </>
  );
}
