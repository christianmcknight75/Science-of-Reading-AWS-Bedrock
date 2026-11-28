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
}

export interface SourceOut {
  n: number;
  passage_id: string;
  title: string;
  year: number | null;
  source_type: string; // practice_guide | meta_analysis | study | foundational
  section: string | null;
  page: string | null; // printed page label
  passage_text: string;
  quote: string | null; // exact span used; always inside passage_text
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

/** On every feature response (docs/API_CONTRACT.md "Rules every endpoint follows"). */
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
// Matches ../Science-of-Reading-AWS-Bedrock/docs/API_CONTRACT.md "Accounts (closed access)".
// Server models (api/app/accounts.py) were not written yet when this was built.
export type Role = "teacher" | "admin";

export interface Me {
  user_id: number | string;
  name: string;
  email: string;
  district: string;
  role: Role;
  status: "active" | "disabled";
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

// ---------------------------------------------------------------- Groups, lesson plans (docs/API_CONTRACT.md, added 2026-11-28)
// A group is a set of kids (a class, a reading group, an intervention group). Never one child.
export type Color = "sky" | "coral" | "butter" | "mint" | "violet" | "navy";
export type Outcome = "worked" | "so_so" | "not_yet";
export type SkillStatus = "taught" | "in_progress" | "not_yet";
export type ItemType = "lesson_plan" | "story" | "answer";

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
export interface Group {
  id: number;
  name: string;
  grade: Grade;
  color: Color;
  focus_skills: string[];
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
}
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
