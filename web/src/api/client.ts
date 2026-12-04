// Real API client. One function per backend call, typed with ./types.
import { clearToken, getToken, setToken } from "./session";
import {
  ApiError,
  type AccessRequest,
  type ApproveResult,
  type Me,
  type RequestAccessBody,
  type RequestStatus,
  type Role,
  type SignInResult,
  type AskRequest,
  type AskResult,
  type DecodableCheckRequest,
  type Feedback,
  type WordCheck,
  type MistakePair,
  type MistakeResult,
  type Refresher,
  type Story,
  type StoryRequest,
  type TrainingPlan,
  type TrainingTopic,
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
  type PlanSummary,
  type PlanUpdate,
  type SavedItem,
  type SkillStatus,
  type About,
  type ActivityMonth,
  type ActivityRequest,
  type BehaviorOption,
  type BehaviorResult,
  type ClassActivity,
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
  type TrainingFileList,
  type TrainingList,
} from "./types";

export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

async function request<T>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  let r: Response;
  const headers: Record<string, string> = {};
  const isForm = body instanceof FormData; // the browser sets the multipart boundary itself
  if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`; // contract: bearer on everything but sign-in etc.
  try {
    r = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      "We could not reach Reading Helper. Check your connection and try again.",
      0,
    );
  }
  if (!r.ok) {
    let msg = `Something went wrong (${r.status}).`;
    try {
      const j = await r.json();
      if (typeof j.detail === "string") msg = j.detail;
    } catch {
      /* keep the default message */
    }
    if (r.status === 401 && token) {
      clearToken(); // expired or revoked: the app returns to the sign-in screen
      window.dispatchEvent(new Event("rh-signed-out"));
    }
    if (r.status === 404) msg = "This part of Reading Helper is not ready yet.";
    if (r.status === 429) msg = "Too many requests. Wait a moment and try again.";
    if (r.status === 503 && msg.includes("Something went wrong"))
      msg = "Reading Helper can't reach its research service right now. Try again in a moment.";
    throw new ApiError(msg, r.status);
  }
  if (r.status === 204) return undefined as T;
  return (await r.json()) as T;
}

/** Stream the answer with live progress events. Calls onProgress at each pipeline stage.
 *  Throws ApiError on failure (including network errors and server errors). */
export async function askStream(
  req: AskRequest,
  onProgress: (stage: string, message: string) => void,
  signal?: AbortSignal,
): Promise<AskResult> {
  return resultStream("/api/ask-stream", req, onProgress, signal);
}

async function resultStream<T>(
  path: string,
  req: AskRequest | PlanRequest,
  onProgress?: (stage: string, message: string) => void,
  signal?: AbortSignal,
): Promise<T> {
  const token = getToken();
  let r: Response;
  try {
    r = await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(req),
      signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(
      "We could not reach Reading Helper. Check your connection and try again.",
      0,
    );
  }

  if (!r.ok) {
    let msg = `Something went wrong (${r.status}).`;
    try {
      const j = await r.json();
      if (typeof j.detail === "string") msg = j.detail;
    } catch {
      /* keep default */
    }
    if (r.status === 401 && token) {
      clearToken();
      window.dispatchEvent(new Event("rh-signed-out"));
    }
    if (r.status === 429) msg = "Too many requests. Wait a moment and try again.";
    if (r.status === 503 && msg.includes("Something went wrong"))
      msg = "Reading Helper can't reach its research service right now. Try again in a moment.";
    throw new ApiError(msg, r.status);
  }

  const reader = r.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        let event: {
          type: string;
          stage?: string;
          message?: string;
          result?: T;
          status?: number;
        };
        try {
          event = JSON.parse(line.slice(6));
        } catch {
          continue;
        }

        if (event.type === "progress" && event.stage) {
          onProgress?.(event.stage, event.message ?? "");
        } else if (event.type === "result" && event.result) {
          return event.result;
        } else if (event.type === "error") {
          const msg = event.message ?? "Something went wrong. Please try again.";
          throw new ApiError(msg, event.status ?? 500);
        }
      }
    }

    throw new ApiError("The connection ended unexpectedly. Please try again.", 0);
  } finally {
    void reader.cancel().catch(() => {});
  }
}

// Built: api/app/qa.py. 503 = kill switch, 429 = rate limit (message is teacher-ready).
export const ask = (req: AskRequest) => request<AskResult>("POST", "/api/ask", req);

// Phase 4 (built behind the fake model client: docs/architecture/API_CONTRACT.md)
export const makeStory = (req: StoryRequest) => request<Story>("POST", "/api/story", req);
export const diagnoseMistakes = (pairs: MistakePair[]) =>
  request<MistakeResult>("POST", "/api/stuck", { pairs });
export const listTrainingTopics = () => request<TrainingTopic[]>("GET", "/api/training/topics");
export const getTrainingPlan = (topicId: string) =>
  request<TrainingPlan>("GET", `/api/training/topics/${encodeURIComponent(topicId)}`);
/** Plain-code word check (no model): used whenever a teacher changes the sounds. */
export const checkDecodable = (req: DecodableCheckRequest) =>
  request<{ checks: WordCheck[] }>("POST", "/api/decodable/check", req).then((r) => r.checks);
export const getRefresher = () => request<Refresher>("GET", "/api/refresher/today");
export const sendFeedback = (fb: Feedback) => request<void>("POST", "/api/feedback", fb);

// Groups, lesson plans, saved items (docs/architecture/API_CONTRACT.md "Groups, lesson plans and saved items")
export const getGradeTopics = (grade: Grade) =>
  request<GradeTopics>("GET", `/api/grades/${grade}/topics`);
export const listGroups = (grade?: Grade) =>
  request<Group[]>("GET", `/api/classes${grade ? `?grade=${grade}` : ""}`);
export const createGroup = (b: GroupBody) => request<Group>("POST", "/api/classes", b);
export const getGroup = (id: number) => request<GroupDetail>("GET", `/api/classes/${id}`);
export const updateGroup = (id: number, b: GroupBody) =>
  request<Group>("PUT", `/api/classes/${id}`, b);
export const deleteGroup = (id: number) => request<void>("DELETE", `/api/classes/${id}`);
export const addGroupItem = (
  id: number,
  b: { item_type: ItemType; item_id: number; used_on?: string; outcome?: Outcome; note?: string },
) => request<GroupItem>("POST", `/api/classes/${id}/items`, b);
export const updateGroupItem = (
  id: number,
  itemId: number,
  b: { outcome?: Outcome | null; note?: string | null },
) => request<GroupItem>("PUT", `/api/classes/${id}/items/${itemId}`, b);
export const putGroupSkills = (id: number, skills: { skill_key: string; status: SkillStatus }[]) =>
  request<GroupSkill[]>("PUT", `/api/classes/${id}/skills`, { skills });
export const getGroupNext = (id: number) =>
  request<NextSuggestion>("GET", `/api/classes/${id}/next`);
export const listTemplates = () => request<LessonTemplate[]>("GET", "/api/lesson-templates");
export const draftLessonPlan = (
  b: PlanRequest,
  onProgress?: (stage: string, message: string) => void,
  signal?: AbortSignal,
) => resultStream<LessonPlan>("/api/lesson-plans/draft-stream", b, onProgress, signal);
export const listPlans = (groupId?: number) =>
  request<PlanSummary[]>("GET", `/api/lesson-plans${groupId ? `?group_id=${groupId}` : ""}`);
export const getPlan = (id: number) => request<LessonPlan>("GET", `/api/lesson-plans/${id}`);
export const updatePlan = (id: number, b: PlanUpdate) =>
  request<LessonPlan>("PUT", `/api/lesson-plans/${id}`, b);
export const deletePlan = (id: number) => request<void>("DELETE", `/api/lesson-plans/${id}`);
export const checkPlan = (id: number) =>
  request<CheckResult>("POST", `/api/lesson-plans/${id}/check`);
/** Word needs the bearer token, so the file is fetched and handed to the browser as a download. */
export async function exportPlanDocx(id: number): Promise<void> {
  const token = getToken();
  let r: Response;
  try {
    r = await fetch(`${API_URL}/api/lesson-plans/${id}/export.docx`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    throw new ApiError("We could not reach Reading Helper. Check your connection.", 0);
  }
  if (!r.ok) throw new ApiError("We could not make the Word file. Please try again.", r.status);
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = `lesson-plan-${id}.docx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const saveItem = (b: {
  kind: "story" | "answer";
  title: string;
  payload: unknown;
  grade?: Grade;
}) => request<SavedItem>("POST", "/api/saved-items", b);
export const getSavedItem = (id: number) => request<SavedItem>("GET", `/api/saved-items/${id}`);
export const getLibraryTopics = (q?: string) =>
  request<LibraryTopic[]>("GET", `/api/library/topics${q ? `?q=${encodeURIComponent(q)}` : ""}`);

// Accounts (contract: docs/architecture/API_CONTRACT.md). Public: sign-in, request-access, accept-invite.
const keep = async (p: Promise<SignInResult>) => {
  const r = await p;
  setToken(r.access_token);
  return r;
};
export const signIn = (email: string, password: string) =>
  keep(request<SignInResult>("POST", "/api/auth/sign-in", { email, password }));
export const changePassword = (current_password: string, new_password: string) =>
  keep(
    request<SignInResult>("POST", "/api/auth/change-password", { current_password, new_password }),
  );
export const signOutApi = async () => {
  try {
    await request<void>("POST", "/api/auth/sign-out");
  } finally {
    clearToken();
  }
};
/** MP3 of the answer text from the natural voice (Amazon Polly). Throws when it is not available. */
export async function getSpeech(text: string, voice: string): Promise<Blob> {
  const token = getToken();
  let r: Response;
  try {
    r = await fetch(`${API_URL}/api/speech`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ text, voice }),
    });
  } catch {
    throw new ApiError("We could not reach the natural voice.", 0);
  }
  if (!r.ok) throw new ApiError("The natural voice is not available right now.", r.status);
  return r.blob();
}
export const getMe = () => request<Me>("GET", "/api/auth/me");
export const updateMyProfile = (b: { name: string; district: string }) =>
  request<Me>("PUT", "/api/auth/me/profile", b);
export const getResearchUpdated = () =>
  request<{ research_updated: string | null }>("GET", "/api/library/updated").then(
    (r) => r.research_updated,
  );
export const acceptInvite = (email: string, invite_code: string, password: string) =>
  keep(request<SignInResult>("POST", "/api/auth/accept-invite", { email, invite_code, password }));
export const requestAccess = (b: RequestAccessBody) =>
  request<{ message: string }>("POST", "/api/auth/request-access", b);
// --- 2026-11-29: settings, set-up, activity, templates, activities, behaviors, My learning
export const getGrades = () => request<{ enabled: Grade[] }>("GET", "/api/grades");
export const getSettings = () => request<Settings>("GET", "/api/me/settings");
export const putSettings = (b: SettingsBody) => request<Settings>("PUT", "/api/me/settings", b);
export const getOnboarding = () => request<Onboarding>("GET", "/api/me/onboarding");
export const putProfile = (b: { job_role?: string; grades?: Grade[] }) =>
  request<Onboarding>("PUT", "/api/me/profile", b);
export const getActivity = (month?: string) =>
  request<ActivityMonth>("GET", `/api/me/activity${month ? `?month=${month}` : ""}`);
export const listSchoolTemplates = () => request<SchoolTemplate[]>("GET", "/api/templates");
export const deleteSchoolTemplate = (id: number) => request<void>("DELETE", `/api/templates/${id}`);
export async function uploadSchoolTemplate(file: File): Promise<SchoolTemplate> {
  const token = getToken();
  const form = new FormData();
  form.append("file", file);
  let r: Response;
  try {
    r = await fetch(`${API_URL}/api/templates`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    });
  } catch {
    throw new ApiError("We could not reach Reading Helper. Check your connection.", 0);
  }
  if (!r.ok) {
    let msg = `Something went wrong (${r.status}).`;
    try {
      const j = await r.json();
      if (typeof j.detail === "string") msg = j.detail;
    } catch {
      /* keep the default */
    }
    throw new ApiError(msg, r.status);
  }
  return (await r.json()) as SchoolTemplate;
}
export const checkMine = (text: string, grade?: Grade) =>
  request<MineResult>("POST", "/api/lesson-plans/check-mine", { text, grade });
export const buildActivity = (b: ActivityRequest) =>
  request<ClassActivity>("POST", "/api/activities", b);
export const getClassActivity = (id: number) =>
  request<ClassActivity>("GET", `/api/activities/${id}`);
export const markActivityPresented = (id: number) =>
  request<void>("POST", `/api/activities/${id}/presented`);
export const getBehaviorOptions = () => request<BehaviorOption[]>("GET", "/api/behaviors/options");
export const runBehaviors = (b: { about: About; observed: string[]; description?: string }) =>
  request<BehaviorResult>("POST", "/api/behaviors", b);
export const listSavedAnswers = (f: { grade?: string; topic?: string } = {}) => {
  const q = new URLSearchParams({ kind: "answer" });
  if (f.grade) q.set("grade", f.grade);
  if (f.topic) q.set("topic", f.topic);
  return request<SavedList>("GET", `/api/saved-items?${q}`);
};
export const listTrainings = () => request<TrainingList>("GET", "/api/me/trainings");
export const addTraining = (b: {
  title: string;
  provider_kind: ProviderKind;
  when_label: string;
}) => request<Training>("POST", "/api/me/trainings", b);
export const deleteTraining = (id: number) => request<void>("DELETE", `/api/me/trainings/${id}`);
export const uploadTrainingFiles = (id: number, files: File[]) => {
  const form = new FormData();
  for (const f of files) form.append("files", f);
  return request<TrainingFileList>("POST", `/api/me/trainings/${id}/files`, form);
};
export const deleteTrainingFile = (id: number, fileId: string) =>
  request<void>("DELETE", `/api/me/trainings/${id}/files/${fileId}`);
export const getLibrary = () => request<Library>("GET", "/api/library/sources");
export const browsePassages = (id: string, offset = 0) =>
  request<PassagePage>("GET", `/api/library/sources/${id}/passages?offset=${offset}&limit=10`);

export const listAccessRequests = (status: RequestStatus) =>
  request<AccessRequest[]>("GET", `/api/admin/access-requests?status=${status}`);
export const approveAccessRequest = (id: AccessRequest["request_id"], role: Role = "teacher") =>
  request<ApproveResult>("POST", `/api/admin/access-requests/${id}/approve`, { role });
export const denyAccessRequest = (id: AccessRequest["request_id"], reason: string) =>
  request<void>("POST", `/api/admin/access-requests/${id}/deny`, { reason });
