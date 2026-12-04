import { useEffect, useMemo, useState } from "react";
import { listGroups, makeStory, type Group } from "../api";
import { navigate, useLocation } from "../app/router";
import { TopBar } from "../app/Shell";
import { Icon } from "../components/Icon";
import { PageHero } from "../components/PageHero";
import { SaveToGroup } from "../components/SaveToGroup";
import { checkStory, MarksLegend, StoryText } from "../components/StoryText";
import {
  Badge,
  BackLink,
  Button,
  Card,
  ErrorMessage,
  ExampleChip,
  ToggleChip,
} from "../components/ui";
import { ALL_SOUNDS, DEFAULT_SOUNDS } from "../lib/decode";
import { useStored } from "../lib/storage";
import { useAsync } from "../lib/useAsync";
import { useTopics } from "../lib/useTopics";
import { useWordChecks } from "../lib/useWordChecks";

const BASIC_LETTERS = ALL_SOUNDS.filter((g) => g.length === 1);
const DEFAULT_HEART = "a, the, for, me, with, says, they, comes";

export default function MakeStory() {
  const { query } = useLocation();
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupId, setGroupId] = useState<number | null>(
    query.get("group") ? Number(query.get("group")) : null,
  );
  const [taught, setTaught] = useStored<string[]>("rh-sounds", DEFAULT_SOUNDS);
  const [hearts, setHearts] = useState(DEFAULT_HEART);
  const [about, setAbout] = useState("");
  const [n, setN] = useState(0);
  const { byGrade } = useTopics();
  useEffect(() => {
    listGroups().then(setGroups, () => setGroups([]));
  }, []);
  const group = groups.find((g) => g.id === groupId) ?? null;

  // A group fills in the sounds from the topics it has taught or is working on.
  const fromGroup = useMemo(() => {
    if (!group || !byGrade) return null;
    const st = new Map(group.skills.map((s) => [s.skill_key, s.status]));
    const own = byGrade[group.grade]
      .filter((t) => ["taught", "in_progress"].includes(st.get(t.id) ?? ""))
      .flatMap((t) => t.graphemes);
    // grades 1 to 3 already have the basic letters; vowel teams alone cannot build words
    return group.grade === "K" ? own : [...BASIC_LETTERS, ...own];
  }, [group, byGrade]);
  useEffect(() => {
    if (fromGroup && fromGroup.length) setTaught([...new Set(fromGroup)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromGroup?.join(",")]);

  const universe = useMemo(() => {
    const extra = (byGrade ? Object.values(byGrade).flat() : []).flatMap((t) => t.graphemes);
    return [...new Set([...ALL_SOUNDS, ...extra])];
  }, [byGrade]);
  const heartList = useMemo(
    () =>
      hearts
        .split(",")
        .map((h) => h.trim().toLowerCase())
        .filter((h) => /^[a-z]{1,20}$/.test(h)),
    [hearts],
  );
  const known = useMemo(() => new Set(taught), [taught]);
  const { data, error, loading, retry } = useAsync(
    () =>
      makeStory({
        sounds: taught,
        about: about.trim() || undefined,
        variant: n,
        heart_words: heartList,
      }),
    `story${n}`,
  );

  // The server's marks come with the story. When a sound is turned on or off, the server checks
  // every word again (plain code, no model); the story itself is not rewritten.
  const recheck = useWordChecks(data?.words ?? [], taught, heartList);
  const checks = recheck.checks ?? data?.checks ?? null;
  const { tricky, unknown } = checkStory(data?.words ?? [], known, checks);
  const checking = recheck.loading;
  const highlight = taught.filter((g) => g.length >= 2 && !g.includes("_"));
  const toggle = (g: string) =>
    setTaught(known.has(g) ? taught.filter((x) => x !== g) : [...taught, g]);
  const boardWords = useMemo(
    () =>
      [
        ...new Set(
          (data?.words ?? []).map((w) => w.replace(/[^A-Za-z]/g, "").toLowerCase()).filter(Boolean),
        ),
      ].slice(0, 15),
    [data],
  );

  return (
    <>
      <TopBar>
        <BackLink to={group ? `/classes/${group.id}` : "/"}>{group ? group.name : "Home"}</BackLink>
      </TopBar>
      <PageHero title="Make a story they can read">
        <p>
          We only use sounds your kids know, then check every word. No searching, no buying books.
        </p>
      </PageHero>
      <div className="grid items-start gap-[14px] lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <Card aria-labelledby="sounds-legend" className="no-print rh-rise">
          <h2 id="make-h" className="font-heading text-xl font-extrabold tracking-[-0.02em]">
            Make a story
          </h2>
          <div className="mt-3">
            <label htmlFor="story-group" className="block text-sm font-semibold">
              For class
            </label>
            <select
              id="story-group"
              value={groupId ?? ""}
              onChange={(e) => setGroupId(e.target.value ? Number(e.target.value) : null)}
              className="mt-1 min-h-target w-full rounded-row bg-surface px-3 shadow-[inset_0_0_0_1px_var(--color-control-border)]"
            >
              <option value="">No class</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}, {g.grade === "K" ? "kindergarten" : `grade ${g.grade}`}
                </option>
              ))}
            </select>
            {group && (
              <p className="mt-1 text-sm text-muted">
                Sounds below are filled in from this class’s skills.
              </p>
            )}
          </div>
          <fieldset className="mt-4">
            <legend id="sounds-legend" className="text-sm font-semibold">
              Sounds they know{" "}
              <span className="font-normal text-muted">(tap to turn off and watch the check)</span>
            </legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {universe.map((g) => (
                <ToggleChip key={g} pressed={known.has(g)} onClick={() => toggle(g)}>
                  {g}
                </ToggleChip>
              ))}
            </div>
          </fieldset>
          <form
            className="mt-4 flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              setN(n + 1);
            }}
          >
            <div>
              <label htmlFor="hearts" className="block text-sm font-semibold">
                Heart words they know
              </label>
              <input
                id="hearts"
                value={hearts}
                onChange={(e) => setHearts(e.target.value)}
                className="mt-1 min-h-target w-full rounded-row bg-surface px-3 shadow-[inset_0_0_0_1px_var(--color-control-border)]"
                autoComplete="off"
              />
            </div>
            <div>
              <label htmlFor="about" className="block text-sm font-semibold">
                About (optional)
              </label>
              <input
                id="about"
                type="text"
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                maxLength={60}
                placeholder="a pet fish…"
                className="mt-1 min-h-target w-full rounded-row bg-surface px-3 shadow-[inset_0_0_0_1px_var(--color-control-border)]"
              />
            </div>
            <Button type="submit" variant="primary" icon="spark">
              Make a new story
            </Button>
          </form>
        </Card>

        <div aria-live="polite" className="flex flex-col gap-[14px]">
          {loading && (
            <p role="status" className="rh-pulse rounded-card bg-surface p-6 text-lg">
              Making a story from your sounds and checking every word…
            </p>
          )}
          {error && <ErrorMessage onRetry={retry}>{error}</ErrorMessage>}
          {data && (
            <>
              <Card aria-labelledby="story-title" className="rh-rise !p-8">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h2
                    id="story-title"
                    className="font-heading text-3xl font-extrabold tracking-[-0.025em]"
                  >
                    {data.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    {data.example && <ExampleChip />}
                    {checking ? (
                      <Badge tone="plain">Checking every word…</Badge>
                    ) : unknown === 0 ? (
                      <Badge tone="ok">
                        <Icon name="check" className="mr-1 inline h-4 w-4" />
                        Every word checked
                      </Badge>
                    ) : (
                      <Badge tone="warn">
                        <Icon name="alert" className="mr-1 inline h-4 w-4" />
                        {unknown} {unknown === 1 ? "word needs" : "words need"} a new sound
                      </Badge>
                    )}
                  </div>
                </div>
                {data.story_text && (
                  <p className="mt-5 font-body text-2xl leading-[1.75] max-w-[34ch]">
                    {data.story_text}
                  </p>
                )}
                <div className="mt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Word-by-word check
                  </p>
                  <StoryText
                    words={data.words}
                    known={known}
                    checks={checks}
                    highlight={highlight}
                  />
                </div>
                <div className="mt-4">
                  <MarksLegend />
                </div>
                <p role="status" className="mt-3 text-sm text-muted">
                  {checking
                    ? "Checking every word against your sounds…"
                    : unknown > 0
                      ? "This story uses a sound your kids don't know yet, so it can't be printed or saved. Make a new story to get one that fits."
                      : tricky.length > 0
                        ? `Checked: every other word uses sounds they know. ${tricky.length} tricky ${tricky.length === 1 ? "word" : "words"} to teach first: ${tricky.join(", ")}.`
                        : "Checked: every word uses sounds they know."}
                </p>
              </Card>
              <div className="no-print flex flex-wrap items-center gap-2">
                <Button
                  icon="print"
                  disabled={unknown > 0 || checking}
                  onClick={() => window.print()}
                >
                  Print this story
                </Button>
                <Button
                  icon="board"
                  onClick={() =>
                    navigate("/board", {
                      mode: "words",
                      title: data.title,
                      words: boardWords.join(","),
                    })
                  }
                >
                  Show on the class board
                </Button>
                {unknown === 0 && !checking && (
                  <SaveToGroup
                    kind="story"
                    title={data.title}
                    payload={data}
                    defaultGroupId={group?.id}
                    label={group ? `Save to ${group.name}` : "Save to a class"}
                    variant="primary"
                  />
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
