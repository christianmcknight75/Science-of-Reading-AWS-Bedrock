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
} from "./types";

export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

async function request<T>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  let r: Response;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`; // contract: bearer on everything but sign-in etc.
  try {
    r = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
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
    throw new ApiError(msg, r.status);
  }
  if (r.status === 204) return undefined as T;
  return (await r.json()) as T;
}

// Built: api/app/qa.py. 503 = kill switch, 429 = rate limit (message is teacher-ready).
export const ask = (req: AskRequest) => request<AskResult>("POST", "/api/ask", req);

// Phase 4 (built behind the fake model client: docs/API_CONTRACT.md)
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

// Groups, lesson plans, saved items (docs/API_CONTRACT.md "Groups, lesson plans and saved items")
export const getGradeTopics = (grade: Grade) =>
  request<GradeTopics>("GET", `/api/grades/${grade}/topics`);
export const listGroups = (grade?: Grade) =>
  request<Group[]>("GET", `/api/groups${grade ? `?grade=${grade}` : ""}`);
export const createGroup = (b: GroupBody) => request<Group>("POST", "/api/groups", b);
export const getGroup = (id: number) => request<GroupDetail>("GET", `/api/groups/${id}`);
export const updateGroup = (id: number, b: GroupBody) =>
  request<Group>("PUT", `/api/groups/${id}`, b);
export const deleteGroup = (id: number) => request<void>("DELETE", `/api/groups/${id}`);
export const addGroupItem = (
  id: number,
  b: { item_type: ItemType; item_id: number; used_on?: string; outcome?: Outcome; note?: string },
) => request<GroupItem>("POST", `/api/groups/${id}/items`, b);
export const updateGroupItem = (
  id: number,
  itemId: number,
  b: { outcome?: Outcome | null; note?: string | null },
) => request<GroupItem>("PUT", `/api/groups/${id}/items/${itemId}`, b);
export const putGroupSkills = (id: number, skills: { skill_key: string; status: SkillStatus }[]) =>
  request<GroupSkill[]>("PUT", `/api/groups/${id}/skills`, { skills });
export const getGroupNext = (id: number) =>
  request<NextSuggestion>("GET", `/api/groups/${id}/next`);
export const listTemplates = () => request<LessonTemplate[]>("GET", "/api/lesson-templates");
export const draftLessonPlan = (b: PlanRequest) =>
  request<LessonPlan>("POST", "/api/lesson-plans/draft", b);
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
export const saveItem = (b: { kind: "story" | "answer"; title: string; payload: unknown }) =>
  request<SavedItem>("POST", "/api/saved-items", b);
export const getSavedItem = (id: number) => request<SavedItem>("GET", `/api/saved-items/${id}`);
export const getLibraryTopics = (q?: string) =>
  request<LibraryTopic[]>("GET", `/api/library/topics${q ? `?q=${encodeURIComponent(q)}` : ""}`);

// Accounts (contract: docs/API_CONTRACT.md). Public: sign-in, request-access, accept-invite.
const keep = async (p: Promise<SignInResult>) => {
  const r = await p;
  setToken(r.access_token);
  return r;
};
export const signIn = (email: string, password: string) =>
  keep(request<SignInResult>("POST", "/api/auth/sign-in", { email, password }));
export const signOutApi = async () => {
  try {
    await request<void>("POST", "/api/auth/sign-out");
  } finally {
    clearToken();
  }
};
export const getMe = () => request<Me>("GET", "/api/auth/me");
export const acceptInvite = (email: string, invite_code: string, password: string) =>
  keep(request<SignInResult>("POST", "/api/auth/accept-invite", { email, invite_code, password }));
export const requestAccess = (b: RequestAccessBody) =>
  request<{ message: string }>("POST", "/api/auth/request-access", b);
export const listAccessRequests = (status: RequestStatus) =>
  request<AccessRequest[]>("GET", `/api/admin/access-requests?status=${status}`);
export const approveAccessRequest = (id: AccessRequest["request_id"], role: Role = "teacher") =>
  request<ApproveResult>("POST", `/api/admin/access-requests/${id}/approve`, { role });
export const denyAccessRequest = (id: AccessRequest["request_id"], reason: string) =>
  request<void>("POST", `/api/admin/access-requests/${id}/deny`, { reason });
