// Mock API for groups, lesson plans, saved items and library topics. Same rules as the real API:
// a group is a set of kids, free text is refused when it looks like it holds a name, research steps
// are written by the "server" only, and every plan is marked as an example.
// State lives in localStorage so the demo survives a reload; sample groups are seeded once.
import { sources } from "./mock";
import { MOCK_TEMPLATES } from "./mockTemplates";
import {
  ApiError,
  type Adaptation,
  type CheckItem,
  type CheckResult,
  type Grade,
  type GradeTopics,
  type Group,
  type GroupBody,
  type GroupDetail,
  type GroupItem,
  type GroupSkill,
  type ItemType,
  type LessonPlan,
  type LessonTemplate,
  type LibraryTopic,
  type NextSuggestion,
  type Outcome,
  type PlanRequest,
  type PlanSection,
  type PlanSummary,
  type PlanUpdate,
  type Profile,
  type SavedItem,
  type SchoolTemplate,
  type SkillStatus,
  type Story,
  type StoryRequest,
  type Topic,
} from "./types";

const DISCLAIMER =
  "Reading Helper gives research-based ideas. It doesn't evaluate teachers or students, and it never stores student names or work.";
const NOTE = "Same grade-level standard, adapted instruction. Follow each student's own plan.";
const IEP_NOTE = "Check with the IEP team.";
const NAME_MESSAGE =
  "Please leave out names of children, schools and people. Describe the group instead, such as 'Tier 2 group'.";
const delay = () => new Promise((r) => setTimeout(r, window.__MOCK_DELAY__ === 0 ? 0 : 250));

// ---------------------------------------------------------------- grade topics (mirror of config/grade_topics.yaml)
const t = (id: string, name: string, area: string, graphemes: string[] = []): Topic => ({
  id,
  name,
  area,
  graphemes,
});
export const GRADE_TOPICS: Record<Grade, Topic[]> = {
  K: [
    t("rhyme", "Rhyme", "Phonological awareness"),
    t("syllables", "Syllables", "Phonological awareness"),
    t("onset-rime", "Onset and rime", "Phonological awareness"),
    t("phonemes", "Hearing and saying single sounds", "Phonological awareness"),
    t("letter-names-sounds", "Letter names and sounds", "Letters and sounds", [
      "s",
      "a",
      "t",
      "p",
      "i",
      "n",
      "m",
      "c",
      "d",
    ]),
    t("cvc-blending", "Blending CVC words", "Decoding", ["o", "g", "b", "h", "r"]),
    t("high-frequency-words", "High-frequency words", "Word recognition"),
  ],
  "1": [
    t("short-vowels", "Short vowels", "Phonics", ["a", "e", "i", "o", "u"]),
    t("digraphs", "Digraphs (sh, ch, th, wh, ck)", "Phonics", ["sh", "ch", "th", "ck"]),
    t("blends", "Consonant blends", "Phonics"),
    t("cvce", "Silent e (CVCe)", "Phonics", ["a_e", "i_e", "o_e", "u_e"]),
    t("endings", "Endings -s, -ed, -ing", "Word parts"),
    t("decodable-fluency", "Fluency with decodable texts", "Fluency"),
  ],
  "2": [
    t("vowel-teams", "Vowel teams (ee, ea, ai, oa)", "Phonics", ["ee", "ea", "ai", "oa"]),
    t("r-controlled", "R-controlled vowels (ar, or, er, ir, ur)", "Phonics", [
      "ar",
      "or",
      "er",
      "ir",
      "ur",
    ]),
    t("two-syllable", "Two-syllable words", "Word parts"),
    t("prefixes-suffixes", "Prefixes and suffixes", "Word parts"),
    t("fluency", "Fluency", "Fluency"),
    t("vocabulary", "Vocabulary", "Language"),
  ],
  "3": [
    t("multisyllabic", "Multisyllabic words", "Word parts"),
    t("morphology", "Morphology (roots and word parts)", "Word parts"),
    t("fluency", "Fluency", "Fluency"),
    t("comprehension", "Comprehension", "Comprehension"),
    t("vocabulary-context", "Vocabulary in context", "Language"),
  ],
};
export const TOPIC_NOTE =
  "Typical topics, not the state standards. They will be checked against the Mississippi standards file.";

// ---------------------------------------------------------------- state
interface Row extends GroupItem {
  group_id: number;
}
interface State {
  next: number;
  groups: Group[];
  items: Row[];
  skills: Record<number, GroupSkill[]>;
  plans: LessonPlan[];
  saved: SavedItem[];
}
const KEY = "rh-mock-state-v2";
const iso = (daysAgo: number) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
};
const now = () => new Date().toISOString();

let state: State | null = null;
function load(): State {
  if (state) return state;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return (state = JSON.parse(raw) as State);
  } catch {
    /* fall through to the seed */
  }
  state = seed();
  save();
  return state;
}
function save() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore: the demo still works for this page load */
  }
}

/** The server's support-count rule: never store or show a count below 3 ("a few" instead). */
export function band(count: number | null | undefined): { count: number | null; few: boolean } {
  if (count == null || count <= 0) return { count: null, few: false };
  return count < 3 ? { count: null, few: true } : { count, few: false };
}
const supports = (items: { label: string; count?: number | null }[] = []) =>
  items.map((x) => ({ label: x.label, ...band(x.count) }));

function seed(): State {
  const s: State = { next: 100, groups: [], items: [], skills: {}, plans: [], saved: [] };
  // The list is sorted newest first. Give each sample class its own timestamp, one second apart and
  // in the order they are written here, so the first class is always Grade 2 (not whichever one the
  // clock stamped last: three `now()` calls can fall in the same millisecond or in different ones).
  const base = Date.now();
  const stamp = (order: number) => new Date(base - order * 1000).toISOString();
  const g = (
    id: number,
    name: string,
    grade: Grade,
    color: Group["color"],
    focus: string[],
    extra: Pick<Group, "schedule_label" | "readers" | "readers_few" | "supports">,
  ) =>
    s.groups.push({
      id,
      name,
      grade,
      color,
      focus_skills: focus,
      working_on: focus,
      ...extra,
      skills: [],
      item_count: 0,
      created_at: stamp(id),
      updated_at: stamp(id),
    });
  // Sample classes for the demo teacher "Ms. Paudel" (sample data only)
  g(1, "Grade 2 Homeroom", "2", "sky", ["vowel-teams", "r-controlled", "fluency"], {
    schedule_label: "Reading 9:15–10:30",
    readers: 18,
    readers_few: false,
    supports: supports([
      { label: "English learners", count: 4 },
      { label: "Reading well above", count: 2 },
      { label: "One-to-one aide", count: 1 },
    ]),
  });
  g(2, "Grade 1 Period 3", "1", "butter", ["short-vowels", "digraphs"], {
    schedule_label: "Reading 1:00–1:30",
    readers: 5,
    readers_few: false,
    supports: supports([{ label: "Shorter turns" }, { label: "Needs more repetition" }]),
  });
  g(3, "Kindergarten AM", "K", "coral", ["letter-names-sounds", "rhyme", "syllables"], {
    schedule_label: "Mornings",
    readers: 12,
    readers_few: false,
    supports: supports([{ label: "English learners", count: 3 }, { label: "Co-taught" }]),
  });
  const sk = (gid: number, pairs: [string, SkillStatus][]) =>
    (s.skills[gid] = pairs.map(([skill_key, status]) => ({
      skill_key,
      status,
      updated_at: now(),
    })));
  sk(1, [
    ["vowel-teams", "in_progress"],
    ["r-controlled", "not_yet"],
    ["fluency", "in_progress"],
  ]);
  sk(2, [
    ["short-vowels", "taught"],
    ["digraphs", "in_progress"],
  ]);
  sk(3, [
    ["rhyme", "taught"],
    ["syllables", "in_progress"],
    ["letter-names-sounds", "in_progress"],
  ]);
  const addPlan = (
    id: number,
    gid: number,
    skill: string,
    tpl: string,
    ago: number,
    outcome: Outcome | null,
    saved = true,
  ) => {
    const grade = s.groups.find((x) => x.id === gid)!.grade;
    const plan = buildPlan(
      id,
      { template_id: tpl, grade, skill, minutes: 20, profiles: ["whole_class"], group_id: gid },
      `Grade ${grade} group.`,
    );
    plan.saved = saved;
    s.plans.push(plan);
    if (saved)
      s.items.push({
        id: id + 1000,
        group_id: gid,
        item_type: "lesson_plan",
        item_id: id,
        title: plan.title,
        used_on: iso(ago),
        outcome,
        note: null,
      });
  };
  addPlan(1, 1, "Vowel teams ee and ea", "gradual_release", 4, "worked");
  addPlan(2, 1, "r-controlled ar and or", "gradual_release", 8, "so_so");
  addPlan(3, 1, "Vowel teams ai and ay", "gradual_release", 0, null, false);
  addPlan(4, 2, "Blending CVC words", "small_group_intervention", 1, "worked");
  const ans = (
    id: number,
    title: string,
    short: string,
    label: string,
    grade: Grade,
    ago: number,
    myth = false,
  ) =>
    s.saved.push({
      id,
      kind: "answer",
      title,
      grade,
      payload: {
        short_answer: short,
        evidence_label: label,
        watch_out: myth ? { myth: "x" } : null,
      },
      created_at: new Date(Date.now() - ago * 864e5).toISOString(),
    });
  ans(
    21,
    "My kids know letter sounds but can't read words",
    "Blending needs daily practice, starting with two sounds, then three, linked to letters.",
    "Very sure",
    "2",
    5,
  );
  ans(
    22,
    "How long should a small group run in first grade?",
    "Shorter and more often beats one long block. The evidence on exact minutes is thin.",
    "Not sure yet",
    "1",
    10,
  );
  ans(
    23,
    "Do my kindergarteners need to know letter names first?",
    "Letter names and sounds are taught together, not one then the other.",
    "Fairly sure",
    "K",
    17,
    true,
  );
  s.saved.push(
    { id: 11, kind: "story", title: "Story: Rain on the Train", payload: {}, created_at: now() },
    {
      id: 12,
      kind: "answer",
      title: "How long should a fluency reread be?",
      payload: {},
      created_at: now(),
    },
  );
  s.items.push(
    {
      id: 1101,
      group_id: 1,
      item_type: "story",
      item_id: 11,
      title: "Story: Rain on the Train",
      used_on: iso(3),
      outcome: "worked",
      note: null,
    },
    {
      id: 1102,
      group_id: 1,
      item_type: "answer",
      item_id: 12,
      title: "How long should a fluency reread be?",
      used_on: iso(7),
      outcome: null,
      note: null,
    },
  );
  return s;
}

// ---------------------------------------------------------------- privacy (approximate demo of the server's name check)
const FIRST_NAMES =
  /\b(Jamal|Maria|Aaliyah|Marcus|Emma|Liam|Sophia|Noah|Olivia|Mia|Ava|Jayden|Tyrone|Maya|Carlos|Aiden)\b/i;
const SCHOOL = /\b[A-Z][a-z]+ (Elementary|Primary|Academy|School)\b/;
export function nameCheck(...texts: (string | null | undefined)[]) {
  for (const x of texts)
    if (x && (FIRST_NAMES.test(x) || SCHOOL.test(x))) throw new ApiError(NAME_MESSAGE, 422);
}
const notFound = (what: string) => new ApiError(`I could not find that ${what}.`, 404);

// ---------------------------------------------------------------- topics, templates
export async function getGradeTopics(grade: Grade): Promise<GradeTopics> {
  await delay();
  if (!GRADE_TOPICS[grade]) throw new ApiError("Please check what you entered and try again.", 422);
  return { grade, label: "Typical topics", note: TOPIC_NOTE, topics: GRADE_TOPICS[grade] };
}
export async function listTemplates(): Promise<LessonTemplate[]> {
  await delay();
  return MOCK_TEMPLATES;
}
const LIBRARY_TOPICS: LibraryTopic[] = [
  {
    id: "phonemic-awareness",
    title: "Teaching phonemic awareness",
    ask: "How should I teach phonemic awareness in kindergarten?",
  },
  {
    id: "phonics",
    title: "Explicit, systematic phonics",
    ask: "What does research say about explicit, systematic phonics instruction?",
  },
  {
    id: "blending",
    title: "Blending sounds into words",
    ask: "How do I teach kindergartners to blend sounds into words?",
  },
  {
    id: "fluency",
    title: "Reading fluency",
    ask: "What does research say about improving reading fluency?",
  },
  {
    id: "vocabulary",
    title: "Vocabulary instruction",
    ask: "What does research say about teaching vocabulary in second grade?",
  },
  {
    id: "english-learners",
    title: "Supporting English learners",
    ask: "How can I support English learners who are learning to read in English?",
  },
];
export async function getLibraryTopics(q?: string): Promise<LibraryTopic[]> {
  await delay();
  const words = (q ?? "")
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 3);
  const score = (l: LibraryTopic) =>
    words.filter((w) => (l.title + l.ask).toLowerCase().includes(w)).length;
  return [...LIBRARY_TOPICS].sort((a, b) => score(b) - score(a)).slice(0, 3);
}

// ---------------------------------------------------------------- groups
const withSkills = (g: Group): Group => {
  const s = load();
  const items = s.items.filter((i) => i.group_id === g.id);
  return { ...g, skills: s.skills[g.id] ?? [], item_count: items.length };
};
const own = (id: number): Group => {
  const g = load().groups.find((x) => x.id === id);
  if (!g) throw notFound("group");
  return g;
};
export async function listGroups(grade?: Grade): Promise<Group[]> {
  await delay();
  return load()
    .groups.filter((g) => !grade || g.grade === grade)
    .map(withSkills)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}
function classFields(b: GroupBody) {
  const r = band(b.readers);
  return {
    schedule_label: b.schedule_label?.trim() || null,
    readers: r.count,
    readers_few: r.few,
    supports: supports((b.supports ?? []).filter((x) => x.label.trim())),
  };
}
export async function createGroup(b: GroupBody): Promise<Group> {
  await delay();
  const s = load();
  const name = b.name.trim();
  if (!name) throw new ApiError("Please give the group a name.", 422);
  nameCheck(
    name,
    ...(b.focus_skills ?? []),
    b.schedule_label,
    ...(b.supports ?? []).map((x) => x.label),
  );
  if (s.groups.length >= 30)
    throw new ApiError("You can keep up to 30 groups. Remove one first.", 422);
  const g: Group = {
    id: s.next++,
    name,
    grade: b.grade,
    color: b.color ?? "sky",
    focus_skills: b.focus_skills ?? [],
    working_on: b.focus_skills ?? [],
    ...classFields(b),
    skills: [],
    item_count: 0,
    created_at: now(),
    updated_at: now(),
  };
  s.groups.push(g);
  save();
  return withSkills(g);
}
export async function getGroup(id: number): Promise<GroupDetail> {
  await delay();
  const g = own(id);
  const items = load()
    .items.filter((i) => i.group_id === id)
    .sort((a, b) => b.used_on.localeCompare(a.used_on) || b.id - a.id)
    .map(({ group_id: _g, ...rest }) => (void _g, rest));
  return { ...withSkills(g), items };
}
export async function updateGroup(id: number, b: GroupBody): Promise<Group> {
  await delay();
  const g = own(id);
  nameCheck(b.name, ...(b.focus_skills ?? []));
  nameCheck(b.schedule_label, ...(b.supports ?? []).map((x) => x.label));
  Object.assign(g, {
    name: b.name.trim(),
    grade: b.grade,
    color: b.color ?? g.color,
    focus_skills: b.focus_skills ?? [],
    working_on: b.focus_skills ?? [],
    ...classFields(b),
    updated_at: now(),
  });
  save();
  return withSkills(g);
}
export async function deleteGroup(id: number): Promise<void> {
  await delay();
  own(id);
  const s = load();
  s.groups = s.groups.filter((g) => g.id !== id);
  s.items = s.items.filter((i) => i.group_id !== id);
  save();
}
export async function addGroupItem(
  id: number,
  b: { item_type: ItemType; item_id: number; used_on?: string; outcome?: Outcome; note?: string },
): Promise<GroupItem> {
  await delay();
  own(id);
  nameCheck(b.note);
  const s = load();
  const title =
    b.item_type === "lesson_plan"
      ? s.plans.find((p) => p.id === b.item_id)?.title
      : s.saved.find((x) => x.id === b.item_id)?.title;
  if (!title) throw notFound("item");
  let row = s.items.find(
    (i) => i.group_id === id && i.item_type === b.item_type && i.item_id === b.item_id,
  );
  if (!row) {
    row = {
      id: s.next++,
      group_id: id,
      item_type: b.item_type,
      item_id: b.item_id,
      title,
      used_on: b.used_on ?? iso(0),
      outcome: b.outcome ?? null,
      note: b.note ?? null,
    };
    s.items.push(row);
  }
  own(id).updated_at = now();
  save();
  const { group_id: _g, ...rest } = row;
  void _g;
  return rest;
}
export async function updateGroupItem(
  id: number,
  itemId: number,
  b: { outcome?: Outcome | null; note?: string | null },
): Promise<GroupItem> {
  await delay();
  own(id);
  nameCheck(b.note);
  const row = load().items.find((i) => i.id === itemId && i.group_id === id);
  if (!row) throw notFound("item");
  row.outcome = b.outcome ?? null;
  row.note = b.note ?? null;
  save();
  const { group_id: _g, ...rest } = row;
  void _g;
  return rest;
}
export async function putGroupSkills(
  id: number,
  skills: { skill_key: string; status: SkillStatus }[],
): Promise<GroupSkill[]> {
  await delay();
  own(id);
  nameCheck(...skills.map((k) => k.skill_key));
  load().skills[id] = skills.map((k) => ({ ...k, updated_at: now() }));
  save();
  return load().skills[id];
}
const day = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return `${d.toLocaleDateString("en-US", { month: "short" })} ${d.getDate()}`;
};
export async function getGroupNext(id: number): Promise<NextSuggestion> {
  await delay();
  const g = own(id);
  const s = load();
  const status = new Map((s.skills[id] ?? []).map((k) => [k.skill_key, k.status]));
  const topic = GRADE_TOPICS[g.grade].find((x) => status.get(x.id) !== "taught") ?? null;
  const items = s.items
    .filter((i) => i.group_id === id)
    .sort((a, b) => b.used_on.localeCompare(a.used_on));
  const review = items
    .filter((i) => i.outcome === "worked")
    .slice(0, 2)
    .map((i) => ({
      item_type: i.item_type,
      item_id: i.item_id,
      title: i.title,
      used_on: i.used_on,
    }));
  let reason = topic
    ? `Next in the typical grade ${g.grade} order is ${topic.name.toLowerCase()}.`
    : `This group has covered every typical grade ${g.grade} topic.`;
  if (review[0])
    reason = `${reason.slice(0, -1)}, and ${review[0].title} worked on ${day(review[0].used_on)}.`;
  return { topic, review, reason };
}

// ---------------------------------------------------------------- lesson plans
const PROFILE_LABEL: Record<Profile, string> = {
  whole_class: "Whole class",
  tier2: "Tier 2 group",
  tier3: "Tier 3 group",
  iep: "Students with IEPs",
  english_learners: "English learners",
  advanced: "Advanced readers",
};
const CHANGES: Record<string, [Adaptation["changes"][number]["type"], string][]> = {
  tier2: [
    ["accommodation", "Teach in a small group with many chances for every student to respond."],
    ["accommodation", "Preview the new words or sounds just before the lesson."],
  ],
  tier3: [
    ["accommodation", "Use one skill at a time and more modeling before students try."],
    ["accommodation", "Give feedback right away and re-teach the step students missed."],
  ],
  iep: [
    [
      "accommodation",
      "Allow extra time, a quiet spot or oral answers where writing is not the skill.",
    ],
    ["modification", "Reduce the number of practice words or steps."],
  ],
  english_learners: [
    ["accommodation", "Pair new words with pictures or gestures and let students answer aloud."],
    ["accommodation", "Use sentence frames and let partners rehearse before sharing."],
  ],
  advanced: [
    ["accommodation", "Add longer or less common words with the same pattern."],
    ["accommodation", "Have students write their own sentence with the target words."],
  ],
};
const sayThis = (k: string, step: string) =>
  `For ${step.toLowerCase()}: today we are learning ${k || "a new pattern"}. Watch my mouth, then you try it.`;
const TEXT: Record<string, (skill: string) => string> = {
  objective: (k) => `Students will read and spell words with ${k}, 8 of 10 correct.`,
  assessment: () => "Listen to each student read 4 words aloud, then have them spell 2.",
  audience: () => "Whole group, mixed readers.",
  opening: (k) => `Tell students today's goal: ${k}.\nAsk what they already know about it.`,
  warm_up: () => "Quick review of sounds taught earlier: flash 6 word cards.",
  review: () => "Flash cards of earlier sounds, then 4 review words.",
  i_do: (k) =>
    `Show the ${k} cards. Say the sound, model two words, and think aloud as you read them.`,
  teach: (k) => `Show the ${k} pattern and model three words.`,
  new_concept: (k) => `Say the sound for ${k}, show the spelling, and model reading three words.`,
  before: (k) => `Activate what students know. Explain the task: ${k}.`,
  we_do: () =>
    "Word sort on the board. Read each word together, then sort. Correct mistakes right away.",
  guided: () => "Read and sort words together; every student responds. Correct right away, kindly.",
  guided_practice: () => "Students read and spell words with you. Give feedback right away.",
  during: () =>
    "Prompt as students work in pairs. Ask extension questions for students who finish early.",
  you_do: () => "Partners read a short decodable story, then write 3 words from it.",
  apply: () => "Read a short story with the pattern, then write two words.",
  connected_text: () => "Students read a short decodable text that uses the taught patterns.",
  after: () =>
    "Independent practice. Ask how students found each word, then connect back to the objective.",
  closing: () => "Exit ticket: read 4 words aloud, spell 2.",
  close: () => "Name what the group practised and what comes next.",
  dictation: () =>
    "Say 4 words and one short sentence for students to write; check each word with the group.",
  word_work: () => "Build, read and spell words with letter tiles. Include two tricky words.",
  progress: () =>
    "Most of the group reads 8 of 10 practice words correctly before moving on. Use your school's own assessments for scores.",
  early_finishers: () =>
    "Read the story to a partner, or write a new sentence with a pattern word.",
  extension: () => "Write a new sentence using two pattern words.",
  formative: () => "Walk around and listen as students work; ask guiding questions.",
  summative: () => "Exit ticket checked for accuracy.",
  gifted: () => "Challenge students to write a sentence that uses two pattern words.",
  ell: () => "Pair new words with pictures. Allow oral answers.",
  other_needs: () =>
    "Provide a word list with the pattern highlighted. Check changes with the IEP team.",
};
const title = (skill: string, grade: Grade) => `${skill}, grade ${grade}`;

function buildPlan(id: number, req: PlanRequest, builtFrom: string): LessonPlan {
  const tpl = MOCK_TEMPLATES.find((x) => x.id === req.template_id)!;
  const grade = req.grade as Grade;
  const skill = req.skill ?? "";
  const src = sources("wwcR3");
  let slotDone = false;
  const sections: PlanSection[] = [];
  for (const ts of tpl.sections) {
    if (ts.research_slot && !slotDone) {
      slotDone = true;
      sections.push({
        id: "research_1",
        section_id: ts.id,
        heading: ts.heading,
        kind: "research",
        type: "long_text",
        text: "Teach students to decode words and give them many chances to practice with feedback.",
        minutes: null,
        citations: [1],
      });
    }
    const text = ts.role.includes("standard")
      ? (req.standard_code ?? "")
      : ts.id === "skill" || ts.id === "concept" || ts.id === "lesson_title"
        ? skill
        : (TEXT[ts.id]?.(skill) ?? `Sample text for ${ts.heading.toLowerCase()}. Add your own.`);
    sections.push({
      id: ts.id,
      section_id: ts.id,
      heading: ts.heading,
      kind: "suggestion",
      type: ts.type,
      text,
      minutes: ts.minutes,
      citations: [],
      say_this: ts.minutes && text ? sayThis(skill, ts.heading) : null,
    });
  }
  const profiles = req.profiles?.length ? req.profiles : ["whole_class" as Profile];
  const adaptations: Adaptation[] = profiles
    .filter((p) => p !== "whole_class")
    .map((p) => ({
      profile: p,
      label: PROFILE_LABEL[p],
      note: NOTE,
      changes: (CHANGES[p] ?? []).map(([type, text]) => ({
        type,
        text,
        note: type === "modification" ? IEP_NOTE : null,
      })),
    }));
  return {
    id,
    template_id: tpl.id,
    template_name: tpl.name,
    title: title(skill, grade),
    grade,
    skill,
    standard_code: req.standard_code ?? null,
    minutes: req.minutes ?? 20,
    profiles,
    group_id: req.group_id ?? null,
    built_from: builtFrom,
    saved: false,
    sections,
    adaptations,
    evidence_label: "Fairly sure",
    mixed: false,
    research_says: [
      { text: sections.find((x) => x.kind === "research")?.text ?? "", citations: [1] },
    ],
    sources: src,
    disclaimer: DISCLAIMER,
    content_last_updated: "2026-11-20",
    query_id: 2001,
    created_at: now(),
    updated_at: now(),
    example: true,
  };
}

export async function draftLessonPlan(
  req: PlanRequest,
  schoolTemplate?: SchoolTemplate,
): Promise<LessonPlan> {
  await new Promise((r) => setTimeout(r, window.__MOCK_DELAY__ ?? 900));
  const s = load();
  if (!schoolTemplate && !MOCK_TEMPLATES.some((x) => x.id === req.template_id))
    throw new ApiError("I do not know that lesson template.", 422);
  nameCheck(req.skill, ...(req.materials ?? []));
  if (req.skill && /\b(which|what) tier\b|\bIEP goal/i.test(req.skill))
    throw new ApiError(
      "I can't say which tier a child belongs in. That decision belongs with your school's intervention team and their data.",
      422,
    );
  if (req.skill && /\bunsupported-topic\b/i.test(req.skill))
    throw new ApiError(
      "I did not find research in my library to build this lesson on, so I won't guess. Try a different skill, or ask a question first.",
      422,
    );
  let grade = req.grade;
  let skill = (req.skill ?? "").trim();
  let builtFrom = "Built from your choices (no group).";
  if (req.group_id != null) {
    const g = own(req.group_id);
    grade = g.grade;
    const status = new Map((s.skills[g.id] ?? []).map((k) => [k.skill_key, k.status]));
    if (!skill) skill = (await getGroupNext(g.id)).topic?.name ?? "";
    const names = new Map(GRADE_TOPICS[g.grade].map((x) => [x.id, x.name.toLowerCase()]));
    const skipped = [...new Set([...g.focus_skills, ...status.keys()])]
      .filter((k) => status.get(k) === "taught")
      .map((k) => names.get(k) ?? k);
    const worked = s.items
      .filter((i) => i.group_id === g.id && i.outcome === "worked")
      .sort((a, b) => b.used_on.localeCompare(a.used_on));
    const review = worked
      .slice(0, 2)
      .map((i) => s.plans.find((p) => p.id === i.item_id)?.skill ?? i.title);
    const parts: string[] = [];
    if (skipped.length) parts.push(`skips ${skipped.join(" and ")} (taught)`);
    if (review.length)
      parts.push(`reviews ${review.join(" and ")} (worked ${day(worked[0].used_on)})`);
    const joined = parts.join(", ");
    builtFrom = `Grade ${g.grade} group.${joined ? ` ${joined[0].toUpperCase()}${joined.slice(1)}.` : ""}`;
  }
  if (!grade) throw new ApiError("Pick a grade for this lesson.", 422);
  if (!skill) throw new ApiError("Pick a skill or topic for this lesson.", 422);
  const plan = buildPlan(
    s.next++,
    { ...req, grade, skill, template_id: schoolTemplate ? "bda" : req.template_id },
    builtFrom,
  );
  if (schoolTemplate) {
    plan.template_id = req.template_id;
    plan.template_name = schoolTemplate.name;
  }
  s.plans.push(plan);
  save();
  return plan;
}
const ownPlan = (id: number): LessonPlan => {
  const p = load().plans.find((x) => x.id === id);
  if (!p) throw notFound("lesson plan");
  return p;
};
export async function listPlans(groupId?: number): Promise<PlanSummary[]> {
  await delay();
  return load()
    .plans.filter((p) => p.saved && (groupId == null || p.group_id === groupId))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map((p) => ({
      id: p.id,
      title: p.title,
      template_id: p.template_id,
      grade: p.grade,
      skill: p.skill,
      group_id: p.group_id,
      evidence_label: p.evidence_label,
      updated_at: p.updated_at,
    }));
}
export async function getPlan(id: number): Promise<LessonPlan> {
  await delay();
  return ownPlan(id);
}
export async function updatePlan(id: number, b: PlanUpdate): Promise<LessonPlan> {
  await delay();
  const p = ownPlan(id);
  if (b.title !== undefined) {
    nameCheck(b.title);
    if (!b.title.trim()) throw new ApiError("Please give the lesson plan a title.", 422);
    p.title = b.title.trim();
  }
  for (const [k, v] of Object.entries(b.sections ?? {})) {
    const sec = p.sections.find((x) => x.id === k && x.kind === "suggestion");
    if (!sec)
      throw new ApiError(
        "You can only change the steps written for you, not the research notes.",
        422,
      );
    nameCheck(v);
    sec.text = v;
  }
  if (b.saved != null) p.saved = b.saved;
  p.updated_at = now();
  if (p.saved && p.group_id != null) {
    const s = load();
    if (
      !s.items.some(
        (i) => i.group_id === p.group_id && i.item_type === "lesson_plan" && i.item_id === p.id,
      )
    )
      s.items.push({
        id: s.next++,
        group_id: p.group_id,
        item_type: "lesson_plan",
        item_id: p.id,
        title: p.title,
        used_on: iso(0),
        outcome: null,
        note: null,
      });
  }
  save();
  return p;
}
export async function deletePlan(id: number): Promise<void> {
  await delay();
  ownPlan(id);
  const s = load();
  s.plans = s.plans.filter((p) => p.id !== id);
  s.items = s.items.filter((i) => !(i.item_type === "lesson_plan" && i.item_id === id));
  save();
}

// Rule-based lesson design checklist (same rules as api/app/plan_check.py)
export async function checkPlan(id: number): Promise<CheckResult> {
  await delay();
  const p = ownPlan(id);
  const tpl = MOCK_TEMPLATES.find((x) => x.id === p.template_id)!;
  const texts = new Map(
    p.sections.filter((x) => x.kind === "suggestion").map((x) => [x.id, x.text.trim()]),
  );
  const byRole = (role: string) =>
    tpl.sections.filter((x) => x.role.includes(role)).map((x) => texts.get(x.id) ?? "");
  const items: CheckItem[] = [];
  const obj = byRole("objective").join(" ");
  const measurable =
    /\d+\s*%|\b\d+\s*(of|out of|\/)\s*\d+|\b(at least|with|by|within)\s+\d+|\b(accurate|accurately|correctly|correct)\b|\b(all|most|every|each)\b/i.test(
      obj,
    );
  items.push({
    id: "objective",
    label: "Objective you can measure",
    status: !obj ? "missing" : measurable ? "pass" : "warning",
    fix: !obj
      ? "Add an objective: what students do and how well, like 'read 8 of 10 words'."
      : measurable
        ? "Your objective says what students do and how well."
        : "Say how well students should do it, such as 'with 80% accuracy'.",
  });
  const std = byRole("standard").join(" ") || p.standard_code || "";
  items.push({
    id: "standard",
    label: "Linked to a standard",
    status: std.trim() ? "pass" : "missing",
    fix: std.trim()
      ? "A standard is named."
      : "Add the standard this lesson teaches, such as RF.2.3.",
  });
  const stages = ["model", "guided", "independent"].map(
    (r) => byRole(r).length > 0 && byRole(r).every(Boolean),
  );
  const have = stages.filter(Boolean).length;
  items.push({
    id: "release",
    label: "Moves from modeled to independent",
    status: have === 3 ? "pass" : have ? "warning" : "missing",
    fix:
      have === 3
        ? "Practice moves from modeling to guided to independent."
        : "Fill in every step so students move from watching to trying to doing.",
  });
  const formative = byRole("formative").join(" ");
  items.push({
    id: "formative",
    label: "A way to check during the lesson",
    status: !formative
      ? "missing"
      : /\b(check|watch|listen|monitor|observe|exit ticket|dictation|quiz|ask|note|walk around)/i.test(
            formative,
          )
        ? "pass"
        : "warning",
    fix: !formative
      ? "Add how you will check, like listening to each student read 3 words."
      : "You have a way to check as you teach.",
  });
  const early = byRole("early_finishers").join(" ") || [...texts.values()].join(" ");
  const ok =
    byRole("early_finishers").some(Boolean) ||
    p.adaptations.some((a) => a.profile === "advanced") ||
    /early finish|finish(es|ed)? (early|first)|extension|extend|challenge|extra/i.test(early);
  items.push({
    id: "early_finishers",
    label: "Plan for students who finish early",
    status: ok ? "pass" : "missing",
    fix: ok
      ? "There is a plan for students who finish early."
      : "Add a line for students who finish early, like reading the story to a partner.",
  });
  return {
    items,
    note: "This checks the plan against common lesson-design basics. It does not rate you or your teaching.",
    disclaimer: DISCLAIMER,
  };
}
export async function exportPlanDocx(id: number): Promise<void> {
  await delay();
  ownPlan(id); // example mode: there is no file to give, the screen explains that
  throw new ApiError(
    "Word files are made by the real Reading Helper. In example mode nothing is downloaded.",
    503,
  );
}

// ---------------------------------------------------------------- saved items and stories for groups
/** Saved answers or stories for My learning (the mock of GET /api/saved-items). */
export function savedList(kind: "answer" | "story"): import("./types").SavedAnswer[] {
  return load()
    .saved.filter((x) => x.kind === kind)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((x) => {
      const p = x.payload as {
        short_answer?: string;
        evidence_label?: string;
        watch_out?: unknown;
        grade?: string;
      };
      return {
        id: x.id,
        title: x.title,
        summary: (p.short_answer ?? "").split(/(?<=[.!?])\s/)[0] ?? "",
        evidence_label: p.evidence_label ?? "",
        mixed: false,
        myth_flagged: !!p.watch_out,
        grade: x.grade ?? null,
        topics: topicsOf(x.title),
        created_at: x.created_at,
      };
    });
}
const TOPIC_RULES: [string, RegExp][] = [
  ["Blending and decoding", /blend|decod|sound out/i],
  ["Vowel teams", /vowel team/i],
  ["Letters and sounds", /letter (sound|name)|phoneme/i],
  ["Fluency and rereading", /fluen|reread/i],
  ["Small groups", /small group/i],
];
const topicsOf = (title: string) => TOPIC_RULES.filter(([, re]) => re.test(title)).map(([t]) => t);
export async function getSavedItem(id: number): Promise<SavedItem> {
  await delay();
  const it = load().saved.find((x) => x.id === id);
  if (!it) throw notFound("item");
  return it;
}
export async function saveItem(b: {
  kind: "story" | "answer";
  title: string;
  payload: unknown;
  grade?: Grade;
}): Promise<SavedItem> {
  await delay();
  nameCheck(b.title);
  const s = load();
  const it: SavedItem = {
    id: s.next++,
    kind: b.kind,
    title: b.title.trim(),
    payload: b.payload as Record<string, unknown>,
    grade: b.grade ?? null,
    created_at: now(),
  };
  s.saved.push(it);
  save();
  return it;
}
/** The mock story endpoint with a group: sounds come from the group's topics and the story is saved to it. */
export async function storyForGroup(
  req: StoryRequest,
  base: (r: StoryRequest) => Promise<Story>,
): Promise<Story> {
  if (req.group_id == null) return base(req);
  const g = own(req.group_id);
  let sounds = req.sounds;
  if (!sounds.length) {
    const status = new Map((load().skills[g.id] ?? []).map((k) => [k.skill_key, k.status]));
    sounds = GRADE_TOPICS[g.grade]
      .filter((x) => status.get(x.id) === "taught" || status.get(x.id) === "in_progress")
      .flatMap((x) => x.graphemes)
      .slice(0, 12);
    if (!sounds.length) throw new ApiError("Pick at least one sound this group has learned.", 422);
  }
  const story = await base({ ...req, sounds });
  const saved = await saveItem({ kind: "story", title: story.title, payload: story });
  await addGroupItem(g.id, { item_type: "story", item_id: saved.id });
  return { ...story, saved_item_id: saved.id };
}
/** Sounds a group has taught or is working on (for the story screen's chips). */
export function soundsOf(groupId: number): string[] {
  const g = load().groups.find((x) => x.id === groupId);
  if (!g) return [];
  const status = new Map((load().skills[g.id] ?? []).map((k) => [k.skill_key, k.status]));
  return GRADE_TOPICS[g.grade]
    .filter((x) => ["taught", "in_progress"].includes(status.get(x.id) ?? ""))
    .flatMap((x) => x.graphemes);
}
