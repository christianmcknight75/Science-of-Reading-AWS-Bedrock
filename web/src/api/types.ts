// Types for the teacher app's API.
//
// AnswerResponse, SourceOut, ResearchClaim, StepOut, WatchOut and AskRequest mirror
// api/app/schemas.py exactly (POST /api/ask is the only endpoint built so far).
// Everything below "PROPOSED" is the contract this app expects for the Phase 4 endpoints.
// It is not built yet: mock mode serves it, real mode calls it and shows a friendly error.

export type EvidenceLabel = "Very sure" | "Fairly sure" | "Not sure yet" | "No research found";
export type Grade = "K" | "1" | "2" | "3";

export interface AskRequest {
  question: string;
  grade?: Grade | null;
}

export interface ResearchClaim {
  text: string;
  citations: number[];
  quote_only?: boolean; // text is an exact quotation with a short credit, e.g. (Hiebert, 2024)
  from_training?: boolean; // rests only on the teacher's own training files, not on research
}

export interface SourceOut {
  n: number;
  passage_id: string;
  title: string;
  year: number | null;
  source_type: string; // practice_guide | meta_analysis | study | practice_article | foundational
  section: string | null;
  page: string | null; // printed page label
  passage_text: string;
  quote: string | null; // exact span used; always inside passage_text
  quote_only?: boolean;
  attribution?: string | null; // full credit, set for quote-only sources
  url?: string | null; // the original publication (DOI or official publisher page)
  kind?: "research" | "your_training"; // your_training: from the teacher's own uploaded file
  training_title?: string | null;
  file_name?: string | null;
}

export interface StepOut {
  text: string;
  minutes: number;
}

export interface WatchOut {
  myth: string;
  correction: string;
  citations: number[];
}

export interface AnswerResponse {
  kind: "answer" | "no_research" | "insufficient" | "out_of_scope" | "unavailable";
  question: string; // the question with names removed: the only text the page may show
  evidence_label: string;
  mixed: boolean;
  short_answer: string;
  research_says: ResearchClaim[];
  idea_for_class: StepOut[];
  watch_out: WatchOut | null;
  sources: SourceOut[];
  message: string;
  offer: string;
  disclaimer: string;
  content_last_updated: string | null;
  query_id: number | null; // pass to sendFeedback
}

/** On every feature response (docs/architecture/API_CONTRACT.md "Rules every endpoint follows"). */
export interface Meta {
  disclaimer: string;
  content_last_updated: string | null;
  query_id: number | null;
}

/** Added by mock mode only. The UI shows an "Example" marker whenever this is true. */
export interface Marked {
  example?: boolean;
}
export type AskResult = AnswerResponse & Marked;

// ---------------------------------------------------------------- PROPOSED (Phase 4)

export interface StoryRequest {
  sounds: string[];
  about?: string;
  variant?: number; // 0, 1, 2...: ask for a different story than last time
  heart_words?: string[];
  group_id?: number | null; // with a group and no sounds, the group's taught sounds are used and the story is saved to it
}
/** The server's decodability check of one word (CMU dictionary + grapheme rules, no AI). */
export interface WordCheck {
  word: string;
  status: "decodable" | "heart_word" | "not_decodable" | "unknown";
  decodable: boolean; // true ONLY for "decodable"; a heart word is allowed but never "decodable"
  reason: string;
  graphemes: string[];
  needs: string[]; // untaught graphemes a failing word needs
}
export interface DecodableCheckRequest {
  sounds: string[];
  words: string[];
  heart_words?: string[];
}
export interface Story extends Marked, Meta {
  title: string;
  story_text?: string; // original text with punctuation preserved
  words: string[]; // in reading order
  checks: WordCheck[]; // same length and order as words: the server's marks
  all_decodable: boolean;
  flagged: string[]; // words that are not_decodable or unknown
  evidence_label: string;
  mixed: boolean;
  research_says: ResearchClaim[];
  sources: SourceOut[];
  saved_item_id?: number | null; // set when the story was saved to a group
}

export interface MistakePair {
  word: string;
  said: string;
}
export interface MistakeResult extends Marked, Meta {
  kind: "match" | "no_match";
  pattern: string;
  skill: string;
  try_it: StepOut | null;
  also_watch: string;
  evidence_label: string;
  evidence_note: string;
  research_says: ResearchClaim[]; // the cited basis (empty for no_match)
  sources: SourceOut[];
  message: string;
}

export interface TrainingTopic {
  id: string;
  title: string;
  summary: string;
  training_word: string;
  fits: string;
}
export interface TrainingPlan extends Marked, Meta {
  topic: TrainingTopic;
  remember: { sentence: string; sounds: { letter: string; hint: string }[]; tip: string };
  evidence_label: string;
  mixed: boolean;
  research_says: ResearchClaim[];
  idea: { title: string; minutes: number; steps: string[]; need: string };
  short_idea: { title: string; minutes: number; steps: string[]; need: string };
  if_stuck: string;
  if_easy: string;
  for_english_learners: string;
  sources: SourceOut[];
}

export interface Refresher extends Marked, Meta {
  day: number;
  statement: string;
  is_true: boolean;
  explanation: string;
  citations: number[];
  sources: SourceOut[];
  skills: string[];
  evidence_label: string;
  picked: { minutes: number; kind: string; title: string; you_get: string }[];
}

export interface Feedback {
  rating: "worked" | "so-so" | "stuck";
  query_id?: number | null; // from the answer being rated; sent only when known
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------- Accounts
// Matches ../Science-of-Reading-AWS-Bedrock/docs/architecture/API_CONTRACT.md "Accounts (closed access)".
// Server models (api/app/accounts.py) were not written yet when this was built.
export type Role = "teacher" | "admin";

export interface Me {
  user_id: number | string;
  name: string;
  email: string;
  district: string;
  role: Role;
  status: "active" | "disabled";
  /** An administrator set a temporary password: the person must choose a new one before anything else. */
  must_change_password?: boolean;
}
export interface SignInResult {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  user: Me;
}
export interface RequestAccessBody {
  name: string;
  email: string;
  district: string; // district or school
  job_role?: string; // "Reading coach" etc. Information for the reviewing admin, not a permission
}
export type RequestStatus = "pending" | "approved" | "denied";
export interface AccessRequest {
  request_id: number | string;
  name: string;
  email: string;
  district: string;
  job_role: string | null;
  status: RequestStatus;
  requested_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_reason: string | null;
}
export interface ApproveResult {
  user_id: number | string;
  invite_code: string; // shown to the admin once; production emails it instead
}

// ---------------------------------------------------------------- Groups, lesson plans (docs/architecture/API_CONTRACT.md, added 2026-11-28)
// A group is a set of kids (a class, a reading group, an intervention group). Never one child.
export type Color = "sky" | "coral" | "butter" | "mint" | "violet" | "navy";
export type Outcome = "worked" | "so_so" | "not_yet";
export type SkillStatus = "taught" | "in_progress" | "not_yet";
export type ItemType = "lesson_plan" | "story" | "answer" | "activity";

export interface Topic {
  id: string;
  name: string;
  area: string;
  graphemes: string[];
}
export interface GradeTopics {
  grade: Grade;
  label: string; // "Typical topics"
  note: string;
  topics: Topic[];
}
export interface GroupSkill {
  skill_key: string;
  status: SkillStatus;
  updated_at: string;
}
/** "4 English learners". `count` is never 1 or 2: those arrive as `few` ("a few"). */
export interface Support {
  label: string;
  count: number | null;
  few: boolean;
}
export interface Group {
  id: number;
  name: string;
  grade: Grade;
  color: Color;
  focus_skills: string[]; // "working on"
  working_on: string[]; // same list, the name the screens use
  schedule_label: string | null;
  readers: number | null; // never 1 or 2
  readers_few: boolean;
  supports: Support[];
  skills: GroupSkill[];
  item_count: number;
  created_at: string;
  updated_at: string;
}
export interface GroupItem {
  id: number;
  item_type: ItemType;
  item_id: number;
  title: string;
  used_on: string;
  outcome: Outcome | null;
  note: string | null;
}
export interface GroupDetail extends Group {
  items: GroupItem[];
}
export interface GroupBody {
  name: string;
  grade: Grade;
  color?: Color;
  focus_skills?: string[];
  schedule_label?: string | null;
  readers?: number | null;
  supports?: { label: string; count?: number | null }[];
}
/** A class is what the teacher sees; the API still calls it a group in a few places. */
export type ClassItem = Group;
export interface ReviewItem {
  item_type: ItemType;
  item_id: number;
  title: string;
  used_on: string;
}
export interface NextSuggestion {
  topic: Topic | null;
  review: ReviewItem[];
  reason: string;
}
export interface SavedItem {
  id: number;
  kind: "story" | "answer";
  title: string;
  payload: Record<string, unknown>;
  grade?: Grade | null;
  created_at: string;
}

export type Profile = "whole_class" | "tier2" | "tier3" | "iep" | "english_learners" | "advanced";
export interface TemplateSection {
  id: string;
  heading: string;
  help: string;
  type: "short_text" | "long_text" | "list" | "objective" | "standards";
  minutes: number | null;
  group: string | null;
  layout: "half" | null;
  role: string[];
  research_slot: boolean;
}
export interface LessonTemplate {
  id: string;
  name: string;
  description: string;
  sections: TemplateSection[];
}
export interface PlanRequest {
  template_id: string;
  grade?: Grade;
  skill?: string;
  standard_code?: string;
  minutes?: number;
  materials?: string[];
  profiles?: Profile[];
  group_id?: number | null;
}
export interface PlanSection {
  id: string;
  section_id: string | null;
  heading: string;
  kind: "research" | "suggestion";
  type: string;
  text: string;
  minutes: number | null;
  citations: number[];
  /** A short script to say aloud: timed suggestion steps only, never research. */
  max_edit_length?: number | null;
  say_this?: string | null;
}
export interface Change {
  type: "accommodation" | "modification";
  text: string;
  note: string | null; // modifications: "Check with the IEP team."
}
export interface Adaptation {
  profile: Profile;
  label: string;
  note: string;
  changes: Change[];
}
export interface LessonPlan extends Marked {
  id: number;
  template_id: string;
  template_name: string;
  template_title?: string | null;
  title: string;
  grade: Grade;
  skill: string;
  standard_code: string | null;
  minutes: number;
  profiles: Profile[];
  group_id: number | null;
  built_from: string;
  saved: boolean;
  sections: PlanSection[];
  adaptations: Adaptation[];
  evidence_label: string;
  mixed: boolean;
  research_says: ResearchClaim[];
  sources: SourceOut[];
  disclaimer: string;
  content_last_updated: string | null;
  query_id: number | null;
  created_at: string;
  updated_at: string;
}
export interface PlanSummary {
  id: number;
  title: string;
  template_id: string;
  grade: Grade;
  skill: string;
  group_id: number | null;
  evidence_label: string;
  updated_at: string;
}
export interface PlanUpdate {
  title?: string;
  sections?: Record<string, string>;
  saved?: boolean;
}
export interface CheckItem {
  id: "objective" | "standard" | "release" | "formative" | "early_finishers";
  label: string;
  status: "pass" | "warning" | "missing";
  fix: string;
}
export interface CheckResult {
  items: CheckItem[];
  note: string;
  disclaimer: string;
}
export interface LibraryTopic {
  id: string;
  title: string;
  ask: string;
}

// ---------------------------------------------------------------- Settings, set-up, activity, activities, behaviors, My learning (added 2026-11-29)
export type HelperColor = "midnight" | "pine" | "plum" | "cinnamon" | "cobalt";
export type AnswerStyle = "straight" | "explain" | "kid_friendly";
export type TextSize = "small" | "medium" | "large" | "xlarge";
export interface Settings {
  helper_name: string;
  helper_color: HelperColor;
  answer_style: AnswerStyle;
  text_size: TextSize;
  read_aloud: boolean;
  high_contrast: boolean;
  language: "en";
  voice_input: boolean;
  voice_available: boolean; // false while VOICE_INPUT_ENABLED is off: hide the controls
  helper_colors: { key: HelperColor; label: string; hex: string }[];
  suggested_names: string[];
  answer_styles: Record<AnswerStyle, string>;
}
export type SettingsBody = Partial<
  Pick<
    Settings,
    | "helper_name"
    | "helper_color"
    | "answer_style"
    | "text_size"
    | "read_aloud"
    | "high_contrast"
    | "language"
    | "voice_input"
  >
>;
export interface OnboardingStep {
  id: "details" | "grades" | "helper" | "classes";
  label: string;
  done: boolean;
}
export interface Onboarding {
  steps: OnboardingStep[];
  done_count: number;
  total: number;
  finished: boolean;
  next_step: OnboardingStep["id"] | null;
  banner: "finish_setup" | null;
  grades: Grade[];
  job_role: string | null;
}

export interface Week {
  label: string;
  start: string;
  count: number;
}
export interface KindSummary {
  total: number;
  previous_total: number;
  weeks: Week[];
  note: string;
  summary: string; // text version of the chart
}
export interface ActivityMonth {
  month: string;
  label: string;
  previous_month: string;
  next_month: string | null;
  questions: KindSummary;
  plans: KindSummary;
  activities: KindSummary;
  top_topics: { label: string; count: number }[];
  questions_total: number;
  standards: { code: string; plans: number }[];
  nothing_yet: string[];
  disclaimer: string;
}

export interface SchoolTemplate {
  id: number;
  name: string;
  sections: { id: string; heading: string; position: number }[];
  sections_found: number;
  file_stored: boolean;
  note: string;
  created_at: string;
}
export interface MineClaim {
  sentence: string;
  status: "library_says" | "nothing_found";
  evidence_label: string;
  mixed: boolean;
  research_says: ResearchClaim[];
  sources: SourceOut[];
  message: string;
}
export interface MineResult {
  checklist: CheckResult;
  claims: MineClaim[];
  claims_note: string;
  found: string[];
  disclaimer: string;
}

export type ActivityKind = "whole_class" | "partner" | "moving" | "print" | "story";
export interface ActivityRequest {
  class_id: number;
  working_on: string;
  kind: ActivityKind;
  minutes: 5 | 10 | 15 | 20;
  note?: string;
  variant?: number;
}
export interface ClassActivity extends Marked {
  id: number | null;
  class_id: number;
  class_name: string;
  grade: Grade;
  title: string;
  kind: ActivityKind;
  kind_label: string;
  minutes: number;
  working_on: string;
  summary: string;
  how_it_runs: string[];
  say_this: string[];
  words_to_call: string[];
  checks: WordCheck[];
  all_checked: boolean;
  you_will_need: string;
  make_it_work: { finishing_early: string; english_learners: string; cant_move_around: string };
  why_this_works: { text: string; citations: number[]; note: string };
  evidence_label: string;
  mixed: boolean;
  research_says: ResearchClaim[];
  sources: SourceOut[];
  board: { walls: string[]; items: { word: string; answer: string }[] };
  tags: string[];
  disclaimer: string;
  content_last_updated: string | null;
  query_id: number | null;
  created_at: string | null;
}

export type About = "one_student" | "small_group" | "whole_class";
export interface BehaviorOption {
  id: string;
  label: string;
}
export interface BehaviorSuggestion {
  behavior_id: string;
  rank: string;
  title: string;
  text: string;
  why_likely: string;
  evidence_label: string;
  mixed: boolean;
  evidence_note: string;
  research_says: ResearchClaim[];
  sources: SourceOut[];
}
export interface BehaviorResult {
  about: About;
  subject: string;
  suggestions: BehaviorSuggestion[];
  skipped: { behavior_id: string; label: string; message: string }[];
  follow_ups: {
    id: "build_activity" | "plan_small_group" | "ask_followup" | "save";
    label: string;
  }[];
  plainly: string;
  disclaimer: string;
  content_last_updated: string | null;
}

export interface SavedAnswer {
  id: number;
  title: string;
  summary: string;
  evidence_label: string;
  mixed: boolean;
  myth_flagged: boolean;
  grade: string | null;
  topics: string[];
  created_at: string;
}
export interface SavedList {
  count: number;
  items: SavedAnswer[];
  grades: string[];
  topics: string[];
}
export type ProviderKind = "state" | "district" | "school" | "online" | "other";
export interface TrainingFile {
  id: string;
  training_id: number;
  file_name: string;
  pages: number;
  added_at: string;
}
export interface Training {
  id: number;
  title: string;
  provider_kind: ProviderKind;
  provider_label: string;
  when_label: string;
  note: string;
  files: TrainingFile[];
}
export interface TrainingFileList {
  items: TrainingFile[];
  note: string;
}
export interface TrainingList {
  items: Training[];
  note: string;
}
export interface LibrarySource {
  source_id: string;
  title: string;
  publisher: string | null;
  year: number | null;
  source_type: string;
  status: "current" | "foundational";
  passages: number;
  url?: string | null;
}
export interface Library {
  total: number;
  current: number;
  foundational: number;
  recent_years: number;
  note: string;
  sources: LibrarySource[];
}
export interface PassagePage {
  source: LibrarySource;
  total: number;
  offset: number;
  passages: { passage_id: string; section: string | null; page: string | null; text: string }[];
}
