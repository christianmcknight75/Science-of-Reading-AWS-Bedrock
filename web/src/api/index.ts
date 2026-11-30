// One switch for the whole app: VITE_API_MODE=mock (default) or real.
// Screens import from "../api" and never know which one they got.
import * as real from "./client";
import * as mock from "./mock";

export * from "./types";
import type { StoryRequest } from "./types";

export const API_MODE: "mock" | "real" = import.meta.env.VITE_API_MODE === "real" ? "real" : "mock";
export const IS_MOCK = API_MODE === "mock";

import * as mockAuth from "./mockAuth";
import * as mockGroups from "./mockGroups";
import * as mockMore from "./mockMore";

const impl = IS_MOCK ? mock : real;
const auth = IS_MOCK ? mockAuth : real;
export const ask = impl.ask;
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
export const draftLessonPlan = groups.draftLessonPlan;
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
export const getLibrary = more.getLibrary;
export const browsePassages = more.browsePassages;
export { HELPER_COLORS } from "./mockMore";

export const signIn = auth.signIn;
export const signOutApi = auth.signOutApi;
export const getMe = auth.getMe;
export const acceptInvite = auth.acceptInvite;
export const requestAccess = auth.requestAccess;
export const listAccessRequests = auth.listAccessRequests;
export const approveAccessRequest = auth.approveAccessRequest;
export const denyAccessRequest = auth.denyAccessRequest;
export { MOCK_ACCOUNTS } from "./mockAuth";
export { clearToken, getToken, setToken } from "./session";

export const DISCLAIMER = mock.MOCK_DISCLAIMER; // same wording as api/app/schemas.py DISCLAIMER
export const OFFER = mock.MOCK_OFFER;
/** Footer date. In real mode set VITE_CONTENT_LAST_UPDATED at build time (ISO date). */
export const CONTENT_LAST_UPDATED: string =
  import.meta.env.VITE_CONTENT_LAST_UPDATED ?? mock.MOCK_CONTENT_DATE;
