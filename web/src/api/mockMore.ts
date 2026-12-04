// Example-mode versions of the 2026-11-29 endpoints: settings, set-up progress, your activity,
// school templates, "check what I wrote", class activities, reading behaviors, saved answers,
// trainings and the research library. Same rules as the real API (names refused, counts only,
// support counts below 3 never shown). Everything is sample content, kept in localStorage.
import { MOCK_DISCLAIMER, MOCK_CONTENT_DATE, sources } from "./mock";
import { listGroups, nameCheck, savedList, soundsOf } from "./mockGroups";
import {
  ApiError,
  type About,
  type ActivityMonth,
  type ActivityRequest,
  type BehaviorOption,
  type BehaviorResult,
  type ClassActivity,
  type Grade,
  type KindSummary,
  type Library,
  type MineResult,
  type Onboarding,
  type PassagePage,
  type ProviderKind,
  type SavedList,
  type SchoolTemplate,
  type Settings,
  type SettingsBody,
  type Training,
  type TrainingFile,
  type AskResult,
  type TrainingFileList,
  type TrainingList,
  type Week,
  type WordCheck,
} from "./types";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const delay = () => sleep(window.__MOCK_DELAY__ === 0 ? 0 : 250);

// ---------------------------------------------------------------- state
interface More {
  settings: Settings;
  job_role: string | null;
  grades: Grade[];
  details_done: boolean;
  helper_saved: boolean;
  activities: ClassActivity[];
  templates: SchoolTemplate[];
  trainings: Training[];
  next: number;
}
const KEY = "rh-mock-more-v1";
export const HELPER_COLORS: Settings["helper_colors"] = [
  { key: "midnight", label: "Midnight", hex: "#0B1033" },
  { key: "pine", label: "Pine", hex: "#14614A" },
  { key: "plum", label: "Plum", hex: "#6A3C9C" },
  { key: "cinnamon", label: "Cinnamon", hex: "#85400D" },
  { key: "cobalt", label: "Cobalt", hex: "#2032C4" },
];
const SUGGESTED = ["Pip", "Hoot", "Sage", "Olive", "Scout", "Professor"];
const STYLES = {
  straight: "Straight to the point",
  explain: "Explain it to me",
  kid_friendly: "Kid-friendly, I read it aloud",
} as const;
/** Example mode: the voice flag is off by default, like the real API. `?voice=1` in the URL turns it on for a demo. */
const voiceOn = () => import.meta.env.VITE_VOICE_INPUT_ENABLED === "true";

function fresh(): More {
  return {
    settings: {
      helper_name: "Wren",
      helper_color: "midnight",
      answer_style: "straight",
      text_size: "medium",
      read_aloud: false,
      high_contrast: false,
      language: "en",
      voice_input: false,
      voice_available: voiceOn(),
      helper_colors: HELPER_COLORS,
      suggested_names: SUGGESTED,
      answer_styles: STYLES,
    },
    job_role: "Classroom teacher",
    grades: ["K", "1", "2"],
    details_done: true,
    helper_saved: false,
    activities: [],
    templates: [],
    trainings: [
      {
        id: 1,
        title: "Science of Reading, Module 1 to 4",
        provider_kind: "state",
        provider_label: "State department of education",
        when_label: "Spring 2024",
        note: "Added by you.",
        files: [],
      },
      {
        id: 2,
        title: "Structured literacy for small groups",
        provider_kind: "district",
        provider_label: "District",
        when_label: "August 2026",
        note: "Added by you.",
        files: [],
      },
    ],
    next: 100,
  };
}
let state: More | null = null;
function load(): More {
  if (state) return state;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      state = JSON.parse(raw) as More;
      state.settings.voice_available = voiceOn(); // the flag, not a saved choice
      if (!voiceOn()) state.settings.voice_input = false;
      return state;
    }
  } catch {
    /* fall through */
  }
  state = fresh();
  save();
  return state;
}
function save() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}
const notFound = (what: string) => new ApiError(`I could not find that ${what}.`, 404);

// ---------------------------------------------------------------- settings and set-up
export async function getGrades(): Promise<{ enabled: Grade[] }> {
  return { enabled: ["K", "1", "2", "3"] };
}
export async function getSettings(): Promise<Settings> {
  await delay();
  return { ...load().settings };
}
export async function putSettings(b: SettingsBody): Promise<Settings> {
  await delay();
  const m = load();
  if (b.helper_name !== undefined) {
    const name = b.helper_name.trim().replace(/\s+/g, " ");
    if (!name) throw new ApiError("Please give your helper a name.", 422);
    if (name.length > 20) throw new ApiError("Please check what you entered and try again.", 422);
    if (!SUGGESTED.includes(name) && name !== "Wren") nameCheck(name);
    m.settings.helper_name = name;
  }
  if (b.helper_color) m.settings.helper_color = b.helper_color;
  if (b.answer_style) m.settings.answer_style = b.answer_style;
  if (b.text_size) m.settings.text_size = b.text_size;
  if (b.read_aloud !== undefined) m.settings.read_aloud = b.read_aloud;
  if (b.high_contrast !== undefined) m.settings.high_contrast = b.high_contrast;
  if (b.voice_input !== undefined && voiceOn()) m.settings.voice_input = b.voice_input;
  if (b.helper_name || b.helper_color || b.answer_style) m.helper_saved = true;
  save();
  return { ...m.settings };
}
export async function getOnboarding(): Promise<Onboarding> {
  await delay();
  return onboarding();
}
async function onboarding(): Promise<Onboarding> {
  const m = load();
  const classes = (await listGroups()).length;
  const done = {
    details: m.details_done,
    grades: m.grades.length > 0,
    helper: m.helper_saved,
    classes: classes > 0,
  };
  const labels = {
    details: "Your details",
    grades: "Grades you teach",
    helper: "Your helper",
    classes: "Your classes",
  } as const;
  const steps = (Object.keys(done) as (keyof typeof done)[]).map((id) => ({
    id,
    label: labels[id],
    done: done[id],
  }));
  const left = steps.filter((s) => !s.done);
  return {
    steps,
    done_count: steps.length - left.length,
    total: steps.length,
    finished: left.length === 0,
    next_step: left[0]?.id ?? null,
    banner: left.length ? "finish_setup" : null,
    grades: m.grades,
    job_role: m.job_role,
  };
}
export async function putProfile(b: { job_role?: string; grades?: Grade[] }): Promise<Onboarding> {
  await delay();
  const m = load();
  if (b.job_role !== undefined) {
    nameCheck(b.job_role);
    m.job_role = b.job_role.trim() || null;
    m.details_done = true;
  }
  if (b.grades) {
    if (!b.grades.length || b.grades.some((g) => !["K", "1", "2", "3"].includes(g)))
      throw new ApiError("Please pick at least one grade from the list.", 422);
    m.grades = (["K", "1", "2", "3"] as Grade[]).filter((g) => b.grades!.includes(g));
  }
  save();
  return onboarding();
}

// ---------------------------------------------------------------- your activity (counts only)
const PATTERN = {
  question: [5, 9, 7, 6, 4, 3],
  plan: [1, 2, 2, 2, 1, 1],
  activity: [2, 4, 3, 3, 2, 1],
} as const;
function weeksOf(first: Date, pattern: readonly number[], scale: number): Week[] {
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  const out: Week[] = [];
  let start = new Date(first);
  let i = 0;
  while (start <= last) {
    const toSunday = (7 - start.getDay()) % 7; // days until Sunday
    const end = new Date(start);
    end.setDate(end.getDate() + toSunday); // calendar days, so a clock change cannot shift a week
    if (end > last) end.setTime(last.getTime());
    const mon = start.toLocaleDateString("en-US", { month: "short" });
    out.push({
      label: `${mon} ${start.getDate()}${end > start ? `–${end.getDate()}` : ""}`,
      start: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`,
      count: Math.round(pattern[i % pattern.length] * scale),
    });
    start = new Date(end);
    start.setDate(start.getDate() + 1);
    i++;
  }
  return out;
}
function kind(
  first: Date,
  key: keyof typeof PATTERN,
  noun: string,
  scale: number,
  prev: number,
  note: string,
): KindSummary {
  const weeks = weeksOf(first, PATTERN[key], scale);
  const total = weeks.reduce((a, w) => a + w.count, 0);
  return {
    total,
    previous_total: prev,
    weeks,
    note,
    summary: `${total} ${noun} this month. By week: ${weeks.map((w) => `${w.label}: ${w.count}`).join("; ")}.`,
  };
}
export async function getActivity(month?: string): Promise<ActivityMonth> {
  await delay();
  const today = new Date();
  const thisMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  let first = thisMonth;
  if (month) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
      throw new ApiError("Please pick a month like 2026-11.", 422);
    first = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1);
    if (first > thisMonth) throw new ApiError("That month has not happened yet.", 422);
  }
  const older = +first < +thisMonth; // earlier months show a smaller sample
  const scale = older ? 0.7 : 1;
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const prev = new Date(first.getFullYear(), first.getMonth() - 1, 1);
  const next = new Date(first.getFullYear(), first.getMonth() + 1, 1);
  const q = kind(first, "question", "questions asked", scale, 19, "");
  q.note = `Your busiest week was ${[...q.weeks].sort((a, b) => b.count - a.count)[0].label}.`;
  const p = kind(first, "plan", "lesson plans made", scale, 6, "");
  p.note = `${Math.round(p.total * 0.7)} of the ${p.total} were checked rather than drafted from scratch.`;
  const a = kind(first, "activity", "activities run", scale, 10, "");
  a.note = `${Math.round(a.total * 0.75)} of the ${a.total} were put on the class board.`;
  return {
    month: ym(first),
    label: first.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
    previous_month: ym(prev),
    next_month: +next > +thisMonth ? null : ym(next),
    questions: q,
    plans: p,
    activities: a,
    top_topics: [
      { label: "Blending and decoding", count: 11 },
      { label: "Small groups", count: 7 },
      { label: "Vowel teams", count: 5 },
      { label: "Fluency and rereading", count: 3 },
      { label: "Writing and spelling", count: 1 },
    ],
    questions_total: q.total,
    standards: [
      { code: "RF.2.3a", plans: 4 },
      { code: "RF.2.3b", plans: 3 },
      { code: "RF.2.4b", plans: 2 },
      { code: "L.2.2d", plans: 1 },
    ],
    nothing_yet: ["Vocabulary", "Comprehension"],
    disclaimer: MOCK_DISCLAIMER,
  };
}

// ---------------------------------------------------------------- school templates
export async function listSchoolTemplates(): Promise<SchoolTemplate[]> {
  await delay();
  return [...load().templates].reverse();
}
export async function deleteSchoolTemplate(id: number): Promise<void> {
  await delay();
  const m = load();
  if (!m.templates.some((t) => t.id === id)) throw notFound("template");
  m.templates = m.templates.filter((t) => t.id !== id);
  save();
}
/** Example mode cannot read a Word file, so it returns the headings of the BDA sample template. */
export async function uploadSchoolTemplate(file: File): Promise<SchoolTemplate> {
  await delay();
  if (!file.name.toLowerCase().endsWith(".docx"))
    throw new ApiError(
      "That does not look like a Word (.docx) file. Please save your template as .docx.",
      422,
    );
  const headings = [
    "General information",
    "Standards",
    "Objectives",
    "Materials",
    "Technology",
    "Language demands",
    "Before instruction",
    "During instruction",
    "After instruction",
    "Differentiation",
    "Assessment",
  ];
  const m = load();
  const t: SchoolTemplate = {
    id: m.next++,
    name: file.name.replace(/\.docx$/i, "").slice(0, 80),
    sections: headings.map((heading, i) => ({ id: `s${i + 1}`, heading, position: i + 1 })),
    sections_found: headings.length,
    file_stored: true,
    note: "Your sections are saved. (Example mode: a sample set of sections is shown.)",
    created_at: new Date().toISOString(),
  };
  m.templates.push(t);
  save();
  return t;
}

// ---------------------------------------------------------------- check what I wrote
export async function checkMine(text: string): Promise<MineResult> {
  await delay();
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const l of lines) nameCheck(l);
  const has = (re: RegExp) => lines.some((l) => re.test(l));
  const item = (
    id: "objective" | "standard" | "release" | "formative" | "early_finishers",
    label: string,
    ok: boolean,
    passText: string,
    fix: string,
  ) => ({
    id,
    label,
    status: ok ? ("pass" as const) : ("missing" as const),
    fix: ok ? passText : fix,
  });
  const release = [/model|i do/i, /guided|we do/i, /independent|you do/i].every(has);
  const claims = lines
    .filter((l) => /research|studies|evidence|shown to/i.test(l))
    .slice(0, 3)
    .map((sentence) => ({
      sentence,
      status: "library_says" as const,
      evidence_label: "Very sure",
      mixed: false,
      research_says: [
        {
          text: "Example: brief daily practice blending sounds helps students read words.",
          citations: [1],
        },
      ],
      sources: sources("wwcR2"),
      message: "This is what my library says about the topic. It is not a verdict on your plan.",
    }));
  return {
    checklist: {
      items: [
        item(
          "objective",
          "Measurable objective",
          has(/objective|swbat|students will/i) && has(/\d+\s*%|\d+ of \d+|accura/i),
          "Your objective says what students do and how well.",
          "Add an objective: what students do and how well, like 'read 8 of 10 words'.",
        ),
        item(
          "standard",
          "Standard named",
          has(/\b[A-Z]{1,3}\.\d/),
          "A standard is named.",
          "Add the standard this lesson teaches, such as RF.2.3.",
        ),
        item(
          "release",
          "Modeled, then guided, then independent",
          release,
          "Practice moves from modeling to guided to independent.",
          "Add modeling, guided practice and independent practice.",
        ),
        item(
          "formative",
          "A way to check during the lesson",
          has(/formative|exit ticket|listen|check/i),
          "You have a way to check as you teach.",
          "Add how you will check, like listening to each student read 3 words.",
        ),
        item(
          "early_finishers",
          "A plan for early finishers",
          has(/early finish|extension|finish early/i),
          "There is a plan for students who finish early.",
          "Add a line for students who finish early.",
        ),
      ],
      note: "This checks the plan against common lesson-design basics. It does not rate you or your teaching.",
      disclaimer: MOCK_DISCLAIMER,
    },
    claims,
    claims_note: claims.length
      ? `I looked up ${claims.length} sentence(s) that mention research.`
      : "I did not see sentences that claim research, so there was nothing to look up.",
    found: [],
    disclaimer: MOCK_DISCLAIMER,
  };
}

// ---------------------------------------------------------------- class activities
const KIND_LABEL = {
  whole_class: "Whole-class game",
  partner: "Partner work",
  moving: "Up and moving",
  print: "Print and go",
  story: "Decodable story",
} as const;
const AI_AY = ["rain", "day", "wait", "tray", "mail", "stay", "paint", "play"];
const SHORT = ["cat", "sat", "mat", "pin", "sit", "tin", "map", "dip"];
function check(word: string, gs: string[]): WordCheck {
  return {
    word,
    status: "decodable",
    decodable: true,
    reason: "Every sound has been taught.",
    graphemes: gs,
    needs: [],
  };
}
const split = (w: string, walls: string[]) => {
  const out: string[] = [];
  for (let i = 0; i < w.length;) {
    const two = w.slice(i, i + 2);
    if (walls.includes(two)) {
      out.push(two);
      i += 2;
    } else {
      out.push(w[i]);
      i++;
    }
  }
  return out;
};
export async function buildActivity(req: ActivityRequest): Promise<ClassActivity> {
  await delay();
  nameCheck(req.working_on, req.note);
  const group = (await listGroups()).find((g) => g.id === req.class_id);
  if (!group) throw notFound("group");
  const vowelTeams = /vowel|ai|ay/i.test(req.working_on) || group.grade === "2";
  const words = vowelTeams ? AI_AY : SHORT;
  const walls = vowelTeams ? ["ai", "ay"] : ["a", "i"];
  if (!soundsOf(req.class_id).length && group.grade === "K")
    throw new ApiError(
      "I could not build an activity whose words all pass the sound check for this class. Mark what the class has been taught, then try again.",
      422,
    );
  const m = load();
  const label = KIND_LABEL[req.kind];
  const items = words.map((w) => ({
    word: w,
    answer:
      walls.find((x) => w.includes(x) && (x.length === 2 || !words.includes(x))) ??
      split(w, walls).join(" · "),
  }));
  const act: ClassActivity = {
    example: true,
    id: m.next++,
    class_id: group.id,
    class_name: group.name,
    grade: group.grade,
    title: vowelTeams ? "Rain or Shine Sort" : "Sound Sort",
    kind: req.kind,
    kind_label: label,
    minutes: req.minutes,
    working_on: req.working_on,
    summary: vowelTeams
      ? "Two sides of the room become two spellings. You call a word, the class listens for the vowel team and walks to the side they think it belongs to. Anyone who is unsure stands in the middle and the class helps."
      : "Two signs show two short vowels. You call a word and the class points to the sign they hear.",
    how_it_runs: vowelTeams
      ? [
          "Tape ai on one wall and ay on the other. Middle of the room is “not sure yet”.",
          "Say a word. Everyone walks to the wall they think it belongs to.",
          "Ask one student from each side to explain. Then show the written word.",
          "Anyone in the middle picks a side with a partner before the next word.",
        ]
      : [
          "Put up two signs.",
          "Say a word.",
          "Everyone points to the sign they hear.",
          "Show the word.",
        ],
    say_this: [
      vowelTeams
        ? "Listen for the long a. R-ai-n. Walk, don’t run, to the team you hear. If you’re not sure, stand in the middle. The middle is a good place to be, it means you’re thinking."
        : "Listen for the middle sound. Point to the sign you hear.",
    ],
    words_to_call: words,
    checks: words.map((w) => check(w, split(w, walls))),
    all_checked: true,
    you_will_need: vowelTeams ? "Two signs, some tape, room to walk" : "Two signs and some tape",
    make_it_work: {
      finishing_early: "They call the next word themselves.",
      english_learners: "Show a picture with each word before calling it.",
      cant_move_around: vowelTeams
        ? "Hands up for ai, hands on desk for ay."
        : "Hands up for a, hands on desk for i.",
    },
    why_this_works: {
      text: "Sorting words by spelling pattern while saying them aloud links the sound to the letters, which research links to faster, more accurate reading.",
      citations: [1],
      note: "The game itself is our idea, not a research finding.",
    },
    evidence_label: "Very sure",
    mixed: false,
    research_says: [
      {
        text: "Linking sounds to letters helps students read words more accurately.",
        citations: [1],
      },
    ],
    sources: sources("wwcR3"),
    board: { walls, items },
    tags: [label, `${req.minutes} minutes`, `Grade ${group.grade}`, walls.join(" and ")],
    disclaimer: MOCK_DISCLAIMER,
    content_last_updated: MOCK_CONTENT_DATE,
    query_id: 1002,
    created_at: new Date().toISOString(),
  };
  m.activities.push(act);
  save();
  return act;
}
export async function getClassActivity(id: number): Promise<ClassActivity> {
  await delay();
  const a = load().activities.find((x) => x.id === id);
  if (!a) throw notFound("activity");
  return a;
}
export async function markActivityPresented(): Promise<void> {
  await delay();
}

// ---------------------------------------------------------------- reading behaviors
const BEHAVIORS: (BehaviorOption & {
  title: string;
  text: string;
  why: string;
  label: string;
  note: string;
  src: "wwcR3" | "wwcR2" | "wwcR4" | "uk" | "nrp";
})[] = [
  {
    id: "picture_guess",
    label: "Looked at the picture and said a different word",
    title: "Cover the picture, then ask them to read the word",
    text: "Do it for five minutes a day with two-sound words first, then three. When the picture is gone, guessing stops working and sounding out is the only route left.",
    why: "Reading the first letter and then saying a different word usually means blending is still effortful, so the picture becomes the shortcut.",
    src: "wwcR3",
    note: "Several strong sources agree.",
  },
  {
    id: "ending_dropped",
    label: "Said “jump” when the word was “jumped”",
    title: "Teach -s, -ed and -ing as their own chunks",
    text: "Before reading a word, have them underline the ending with a finger and say it on its own. Then read the whole word.",
    why: "Saying “jump” for “jumped” is common before endings have been taught as parts in their own right.",
    src: "wwcR3",
    note: "One good source supports this.",
  },
  {
    id: "sounds_each",
    label: "Sounded out every word, one at a time",
    title: "Reread a short decodable passage until it flows",
    text: "Pick a short text with only taught sounds. Read it once together, then have them reread it two or three times.",
    why: "Sounding out every word is a normal step. It often means decoding is accurate but not yet automatic.",
    src: "wwcR4",
    note: "The research here is limited or mixed. Treat it as a starting point.",
  },
  {
    id: "cant_retell",
    label: "Read it fine but couldn't tell me what happened",
    title: "Stop after each page and ask what happened",
    text: "Read a short text, pause after each page and ask one simple question. Let them point to the words that answer it.",
    why: "Reading the words accurately and understanding them are separate skills, and each needs practice.",
    src: "nrp",
    note: "One good source supports this.",
  },
  {
    id: "went_quiet",
    label: "Went quiet when I asked them to read out loud",
    title: "Try partner reading before reading to the class",
    text: "Let them whisper-read to a partner or to you first, with a text they have already practised.",
    why: "Going quiet can mean the text feels too hard or the audience feels too big.",
    src: "rti",
    note: "The research here is limited or mixed. Treat it as a starting point.",
  },
  {
    id: "drifted",
    label: "Drifted off partway through the read-aloud",
    title: "Make the read-aloud shorter and more active",
    text: "Read in shorter chunks. Stop to ask a quick question or let children act out a word.",
    why: "Young children's attention is short, and active reading with questions keeps them with the text.",
    src: "nrp",
    note: "The research here is limited or mixed. Treat it as a starting point.",
  },
] as never;
const LABEL_BY_ID: Record<string, string> = {
  picture_guess: "Very sure",
  ending_dropped: "Fairly sure",
  sounds_each: "Not sure yet",
  cant_retell: "Fairly sure",
  went_quiet: "Not sure yet",
  drifted: "Not sure yet",
};
const ORDER = ["Very sure", "Fairly sure", "Not sure yet"];
export async function getBehaviorOptions(): Promise<BehaviorOption[]> {
  await delay();
  return BEHAVIORS.map(({ id, label }) => ({ id, label }));
}
export async function runBehaviors(b: {
  about: About;
  observed: string[];
  description?: string;
}): Promise<BehaviorResult> {
  await delay();
  nameCheck(b.description);
  const cue = (b.description ?? "").toLowerCase();
  const picks = [...b.observed];
  if (/picture|guess/.test(cue) && !picks.includes("picture_guess")) picks.push("picture_guess");
  if (/quiet|shy/.test(cue) && !picks.includes("went_quiet")) picks.push("went_quiet");
  const chosen = picks
    .slice(0, 3)
    .map((id) => BEHAVIORS.find((x) => x.id === id))
    .filter(Boolean) as typeof BEHAVIORS;
  if (!chosen.length)
    throw new ApiError(
      "Pick something you saw, or describe it in your own words (for example: guesses from the picture).",
      422,
    );
  const subject = {
    one_student: "this student",
    small_group: "this small group",
    whole_class: "the class",
  }[b.about];
  const ranked = chosen
    .map((x, i) => ({ x, i, label: LABEL_BY_ID[x.id] }))
    .sort((a, c) => ORDER.indexOf(a.label) - ORDER.indexOf(c.label) || a.i - c.i);
  const RANK = ["Start here", "Then this", "Worth a try"];
  return {
    about: b.about,
    subject,
    suggestions: ranked.map(({ x, label }, i) => ({
      behavior_id: x.id,
      rank: RANK[Math.min(i, 2)],
      title: x.title,
      text: x.text,
      why_likely: x.why.replace("a child", subject),
      evidence_label: label,
      mixed: false,
      evidence_note: x.note,
      research_says: [
        { text: "Example: research links this practice to stronger word reading.", citations: [1] },
      ],
      sources: sources(x.src as "wwcR3"),
    })),
    skipped: [],
    follow_ups: [
      { id: "build_activity", label: "Build an activity for this" },
      {
        id: "plan_small_group",
        label: b.about === "whole_class" ? "Plan a lesson" : "Plan a small group",
      },
      { id: "ask_followup", label: "Ask a follow-up" },
      { id: "save", label: "Save to My learning" },
    ],
    plainly:
      "These are patterns the research links to what you described. They are not a diagnosis, and not a judgement of any child. Placement, tiers, an IEP, or whether to refer a child are decisions for your school team, not for this tool.",
    disclaimer: MOCK_DISCLAIMER,
    content_last_updated: MOCK_CONTENT_DATE,
  };
}

// ---------------------------------------------------------------- My learning
export async function listSavedAnswers(
  f: { grade?: string; topic?: string } = {},
): Promise<SavedList> {
  await delay();
  const all = savedList("answer");
  const shown = all.filter(
    (a) => (!f.grade || a.grade === f.grade) && (!f.topic || a.topics.includes(f.topic)),
  );
  return {
    count: shown.length,
    items: shown,
    grades: [...new Set(all.map((a) => a.grade).filter(Boolean) as string[])].sort(),
    topics: [...new Set(all.flatMap((a) => a.topics))].sort(),
  };
}
const PROVIDERS: Record<ProviderKind, string> = {
  state: "State department of education",
  district: "District",
  school: "School",
  online: "Online course",
  other: "Other",
};
export async function listTrainings(): Promise<TrainingList> {
  await delay();
  return {
    items: [...load().trainings].reverse().map((t) => ({ ...t, files: t.files ?? [] })),
    note: "This is your own list, for your own reference. It is not a record of PD credit and is never reported to anyone.",
  };
}
export async function addTraining(b: {
  title: string;
  provider_kind: ProviderKind;
  when_label: string;
}): Promise<Training> {
  await delay();
  nameCheck(b.title);
  if (!b.title.trim()) throw new ApiError("Please give the training a name.", 422);
  if (!/^(Spring|Summer|Fall|Winter|[A-Z][a-z]{2,8}) (19|20)\d\d$/.test(b.when_label.trim()))
    throw new ApiError("Please write when it was like 'Spring 2024' or 'August 2026'.", 422);
  const m = load();
  const t: Training = {
    id: m.next++,
    title: b.title.trim(),
    provider_kind: b.provider_kind,
    provider_label: PROVIDERS[b.provider_kind],
    when_label: b.when_label.trim(),
    note: "Added by you.",
    files: [],
  };
  m.trainings.push(t);
  save();
  return t;
}
export async function deleteTraining(id: number): Promise<void> {
  await delay();
  const m = load();
  if (!m.trainings.some((t) => t.id === id)) throw notFound("training");
  m.trainings = m.trainings.filter((t) => t.id !== id);
  save();
}
const FILE_TYPES = /\.(pdf|docx|txt)$/i;
const MAX_FILE_BYTES = 10_000_000;
/** Example mode: same limits as the real API (3 types, 10 MB, 5 files per training). */
export async function uploadTrainingFiles(id: number, files: File[]): Promise<TrainingFileList> {
  await delay();
  const m = load();
  const t = m.trainings.find((x) => x.id === id);
  if (!t) throw notFound("training");
  t.files ??= [];
  if (t.files.length + files.length > 5)
    throw new ApiError("You can add up to 5 files to one training. Remove one first.", 422);
  const added: TrainingFile[] = [];
  for (const f of files) {
    if (!FILE_TYPES.test(f.name))
      throw new ApiError(
        "That file type isn't supported. Please use a PDF, a Word (.docx) file or a .txt file.",
        422,
      );
    if (f.size > MAX_FILE_BYTES)
      throw new ApiError("That file is over 10 MB. Please use a smaller one.", 422);
    added.push({
      id: `f${m.next++}`,
      training_id: id,
      file_name: f.name,
      pages: 1,
      added_at: new Date().toISOString(),
    });
  }
  t.files.push(...added);
  save();
  return { items: added, note: "We keep the text, not the file." };
}
export async function deleteTrainingFile(id: number, fileId: string): Promise<void> {
  await delay();
  const t = load().trainings.find((x) => x.id === id);
  if (!t || !t.files.some((f) => f.id === fileId)) throw notFound("file");
  t.files = t.files.filter((f) => f.id !== fileId);
  save();
}
/** Example mode: a question about "sh" finds the teacher's uploaded file, shown as her own training. */
export function ownTrainingSource(question: string): TrainingSourceHit | null {
  if (!/\bsh\b|digraph/i.test(question)) return null;
  for (const t of load().trainings) {
    const f = t.files[0];
    if (f) return { training: t.title, file: f.file_name };
  }
  return null;
}
export interface TrainingSourceHit {
  training: string;
  file: string;
}
/** Adds the teacher's own file to an example answer as a separate, non-research source. */
export function withOwnTraining(a: AskResult, question: string): AskResult {
  const hit = a.kind === "answer" ? ownTrainingSource(question) : null;
  if (!hit) return a;
  const n = a.sources.length + 1;
  return {
    ...a,
    research_says: [
      ...a.research_says,
      {
        text: "Your handout teaches the sh digraph as one sound made by two letters.",
        citations: [n],
        from_training: true,
      },
    ],
    sources: [
      ...a.sources,
      {
        n,
        passage_id: "tp_example_000",
        title: `From your training: ${hit.training}`,
        year: null,
        source_type: "your_training",
        section: null,
        page: null,
        passage_text:
          "Two letters, s and h, work together to make one sound, /sh/. Show the sh digraph on a card and say the /sh/ sound.",
        quote: "Two letters, s and h, work together to make one sound",
        url: null,
        kind: "your_training",
        training_title: hit.training,
        file_name: hit.file,
      },
    ],
  };
}
const LIB = [
  {
    source_id: "example_ies_k3",
    url: "https://ies.ed.gov/ncee/wwc/PracticeGuide/21",
    title: "Foundational Skills to Support Reading for Understanding in K–3rd Grade",
    publisher: "IES What Works Clearinghouse",
    year: 2016,
    source_type: "practice_guide",
    status: "current",
    passages: 1619,
  },
  {
    source_id: "example_nrp",
    url: "https://www.nichd.nih.gov/publications/pubs/nrp/smallbook",
    title: "Report of the National Reading Panel: Teaching Children to Read",
    publisher: "NICHD",
    year: 2000,
    source_type: "foundational",
    status: "foundational",
    passages: 571,
  },
  {
    source_id: "example_rti",
    url: "https://ies.ed.gov/ncee/wwc/practiceguide/3",
    title: "Assisting Students Struggling with Reading (RTI)",
    publisher: "IES What Works Clearinghouse",
    year: 2009,
    source_type: "practice_guide",
    status: "foundational",
    passages: 210,
  },
  {
    source_id: "example_uk",
    title: "The reading framework",
    publisher: "Department for Education (England)",
    year: 2023,
    source_type: "government_guide",
    status: "current",
    passages: 380,
  },
] as const;
export async function getLibrary(): Promise<Library> {
  await delay();
  return {
    total: LIB.length,
    current: LIB.filter((s) => s.status === "current").length,
    foundational: LIB.filter((s) => s.status === "foundational").length,
    recent_years: 10,
    note: "The last 10 years, plus a short list of foundational federal documents kept regardless of age. Nothing is pulled from the open web.",
    sources: LIB.map((s) => ({ ...s })),
  };
}
export async function browsePassages(id: string, offset = 0): Promise<PassagePage> {
  await delay();
  const s = LIB.find((x) => x.source_id === id);
  if (!s) throw notFound("source");
  const bank = sources("wwcR2", "wwcR3", "wwcR4");
  const passages = bank.slice(offset, offset + 10).map((p) => ({
    passage_id: `${id}_${p.passage_id}`,
    section: p.section,
    page: p.page,
    text: p.passage_text,
  }));
  return { source: { ...s }, total: bank.length, offset, passages };
}
