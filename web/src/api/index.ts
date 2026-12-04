// One switch for the whole app: VITE_API_MODE=mock (default) or real.
// Screens import from "../api" and never know which one they got.
import * as real from "./client";
import * as mock from "./mock";

export * from "./types";
import type { AskRequest, AskResult, StoryRequest } from "./types";

export const API_MODE: "mock" | "real" = import.meta.env.VITE_API_MODE === "real" ? "real" : "mock";
export const IS_MOCK = API_MODE === "mock";

import * as mockAuth from "./mockAuth";
import * as mockGroups from "./mockGroups";
import * as mockMore from "./mockMore";

const impl = IS_MOCK ? mock : real;
const auth = IS_MOCK ? mockAuth : real;
export const ask: typeof real.ask = IS_MOCK
  ? async (req) => mockMore.withOwnTraining(await mock.ask(req), req.question)
  : real.ask;

/** Stream the answer with live progress events. In example mode the stages are simulated. */
export const askStream: (
  req: AskRequest,
  onProgress: (stage: string, message: string) => void,
  signal?: AbortSignal,
) => Promise<AskResult> = IS_MOCK
  ? async (req, onProgress) => {
      const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
      onProgress("routing", "Reading your question");
      await pause(150);
      onProgress("searching", "Searching the research library");
      await pause(300);
      onProgress("writing", "Writing the answer");
      await pause(350);
      onProgress("checking", "Checking every claim against its source");
      await pause(150);
      return mockMore.withOwnTraining(await mock.ask(req), req.question);
    }
  : real.askStream;
export const makeStory = IS_MOCK
  ? (req: StoryRequest) => mockGroups.storyForGroup(req, mock.makeStory)
  : real.makeStory;
export const diagnoseMistakes = impl.diagnoseMistakes;
export const listTrainingTopics = impl.listTrainingTopics;
export const getTrainingPlan = impl.getTrainingPlan;
export const getRefresher = impl.getRefresher;
export const checkDecodable = impl.checkDecodable;
export const sendFeedback = impl.sendFeedback;

const groups = IS_MOCK ? mockGroups : real;
export const getGradeTopics = groups.getGradeTopics;
export const listGroups = groups.listGroups;
export const createGroup = groups.createGroup;
export const getGroup = groups.getGroup;
export const updateGroup = groups.updateGroup;
export const deleteGroup = groups.deleteGroup;
export const addGroupItem = groups.addGroupItem;
export const updateGroupItem = groups.updateGroupItem;
export const putGroupSkills = groups.putGroupSkills;
export const getGroupNext = groups.getGroupNext;
export const listTemplates = groups.listTemplates;
export const draftLessonPlan: typeof real.draftLessonPlan = IS_MOCK
  ? async (request) => {
      const uploaded = request.template_id.startsWith("teacher:")
        ? (await mockMore.listSchoolTemplates()).find(
            (t) => `teacher:${t.id}` === request.template_id,
          )
        : undefined;
      return mockGroups.draftLessonPlan(request, uploaded);
    }
  : real.draftLessonPlan;
export const listPlans = groups.listPlans;
export const getPlan = groups.getPlan;
export const updatePlan = groups.updatePlan;
export const deletePlan = groups.deletePlan;
export const checkPlan = groups.checkPlan;
export const exportPlanDocx = groups.exportPlanDocx;
export const saveItem = groups.saveItem;
export const getSavedItem = groups.getSavedItem;
export const getLibraryTopics = groups.getLibraryTopics;

const more = IS_MOCK ? mockMore : real;
export const getGrades = more.getGrades;
export const getSettings = more.getSettings;
export const putSettings = more.putSettings;
export const getOnboarding = more.getOnboarding;
export const putProfile = more.putProfile;
export const getActivity = more.getActivity;
export const listSchoolTemplates = more.listSchoolTemplates;
export const uploadSchoolTemplate = more.uploadSchoolTemplate;
export const deleteSchoolTemplate = more.deleteSchoolTemplate;
export const checkMine = more.checkMine;
export const buildActivity = more.buildActivity;
export const getClassActivity = more.getClassActivity;
export const markActivityPresented = more.markActivityPresented;
export const getBehaviorOptions = more.getBehaviorOptions;
export const runBehaviors = more.runBehaviors;
export const listSavedAnswers = more.listSavedAnswers;
export const listTrainings = more.listTrainings;
export const addTraining = more.addTraining;
export const deleteTraining = more.deleteTraining;
export const uploadTrainingFiles = more.uploadTrainingFiles;
export const deleteTrainingFile = more.deleteTrainingFile;
export const getLibrary = more.getLibrary;
export const browsePassages = more.browsePassages;
export { HELPER_COLORS } from "./mockMore";

export const signIn = auth.signIn;
export const signOutApi = auth.signOutApi;
export const changePassword = auth.changePassword;
export const getMe = auth.getMe;
/** Natural voice audio. Example mode has none, so listening uses the browser voice. */
export const getSpeech: (text: string, voice: string) => Promise<Blob> = IS_MOCK
  ? () => Promise.reject(new Error("no natural voice here"))
  : real.getSpeech;
export const updateMyProfile = auth.updateMyProfile;
export const acceptInvite = auth.acceptInvite;
export const requestAccess = auth.requestAccess;
export const listAccessRequests = auth.listAccessRequests;
export const approveAccessRequest = auth.approveAccessRequest;
export const denyAccessRequest = auth.denyAccessRequest;
export { MOCK_ACCOUNTS } from "./mockAuth";
export { clearToken, getToken, setToken } from "./session";

/** The one disclaimer, shown the same way everywhere. Same wording as api/app/schemas.py DISCLAIMER. */
export const DISCLAIMER = mock.MOCK_DISCLAIMER;
export const OFFER = mock.MOCK_OFFER;
/** Date shown as "Library last updated <date>" on the Research library page and in the answer note. Real mode asks the API (newest approved source);
 *  mock mode uses a fixed date. null hides the line. */
export const getResearchUpdated: () => Promise<string | null> = IS_MOCK
  ? async () => mock.MOCK_CONTENT_DATE
  : real.getResearchUpdated;
