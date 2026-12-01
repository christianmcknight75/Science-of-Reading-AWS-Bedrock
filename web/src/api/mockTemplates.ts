// Mock copies of the four lesson templates (the real ones are config/lesson_templates/*.yaml and come
// from GET /api/lesson-templates). Only what the screens need: id, heading, type, minutes, roles.
import type { LessonTemplate, TemplateSection } from "./types";

type Opt = Partial<
  Pick<TemplateSection, "minutes" | "group" | "layout" | "role" | "research_slot">
>;
const sec = (
  id: string,
  heading: string,
  type: TemplateSection["type"],
  help: string,
  o: Opt = {},
): TemplateSection => ({
  id,
  heading,
  help,
  type,
  minutes: o.minutes ?? null,
  group: o.group ?? null,
  layout: o.layout ?? null,
  role: o.role ?? [],
  research_slot: o.research_slot ?? false,
});

export const MOCK_TEMPLATES: LessonTemplate[] = [
  {
    id: "gradual_release",
    name: "Gradual release (I do, We do, You do)",
    description:
      "Opening, I do, We do, You do and Closing, with objective, standard, assessment and audience.",
    sections: [
      sec("standard", "Standards of Learning", "standards", "The standard this lesson teaches.", {
        role: ["standard"],
      }),
      sec(
        "audience",
        "Grade level, student audience",
        "short_text",
        "Grade and the kind of group.",
      ),
      sec("objective", "Objective", "objective", "What students will do, and how well.", {
        role: ["objective"],
      }),
      sec("assessment", "Lesson Assessment", "long_text", "How you will check.", {
        role: ["formative"],
      }),
      sec("opening", "Opening", "list", "Tell students the purpose.", {
        minutes: 3,
        research_slot: true,
      }),
      sec("i_do", "I Do", "list", "You model the skill.", {
        minutes: 5,
        role: ["model"],
        research_slot: true,
      }),
      sec("we_do", "We Do", "list", "Students practise with you.", {
        minutes: 7,
        role: ["guided"],
        research_slot: true,
      }),
      sec("you_do", "You Do", "list", "Students practise on their own.", {
        minutes: 7,
        role: ["independent"],
      }),
      sec("closing", "Closing", "list", "Bring students back to the objective.", { minutes: 3 }),
    ],
  },
  {
    id: "bda",
    name: "BDA lesson plan (Before, During, After)",
    description:
      "The full BDA plan, with language demands, Before / During / After, differentiation and assessment.",
    sections: [
      sec("lesson_title", "Lesson Title", "short_text", "A short name.", {
        group: "General Information",
      }),
      sec("subjects", "Subject(s)", "short_text", "For example, ELA."),
      sec("grade_setting", "Grade/Level/Setting", "short_text", "Grade and the kind of group."),
      sec(
        "prerequisites",
        "Prerequisite Skills/Prior Knowledge",
        "list",
        "What students already know.",
      ),
      sec("standards", "State/National Academic Standard(s)", "standards", "The standard code.", {
        group: "Standards and Objectives",
        role: ["standard"],
      }),
      sec("objective", "Learning Objective(s)", "objective", "Condition, behavior and criterion.", {
        role: ["objective"],
      }),
      sec("materials", "Materials", "list", "What you need.", {
        group: "Materials / Technology",
        layout: "half",
      }),
      sec("technology", "Technology", "list", "Optional.", { layout: "half" }),
      sec(
        "language_function",
        "Language Function",
        "short_text",
        "The active verb in the outcome.",
        { group: "Language Demands" },
      ),
      sec("language_vocabulary", "Vocabulary", "list", "Key words."),
      sec(
        "language_discourse",
        "Discourse and/or Syntax",
        "long_text",
        "How students talk and write.",
      ),
      sec("language_supports", "Planned Language Supports", "list", "Temporary supports."),
      sec("before", "Before Instruction (Engage)", "list", "Activate prior knowledge.", {
        group: "Instructional Strategies and Learning Tasks",
        minutes: 5,
        role: ["model"],
        research_slot: true,
      }),
      sec(
        "during",
        "During Instruction (Explore/Guided Practice)",
        "list",
        "Questions and prompts.",
        { minutes: 10, role: ["guided"], research_slot: true },
      ),
      sec("after", "After Instruction (Independent Practice)", "list", "Discussion and closure.", {
        minutes: 8,
        role: ["independent"],
      }),
      sec("closing", "Culminating or closing Activity", "list", "Wrap up and check.", {
        minutes: 3,
      }),
      sec("gifted", "Gifted and Talented", "list", "Stretch for students ready for more.", {
        group: "Differentiated Instruction",
        role: ["early_finishers"],
      }),
      sec("ell", "ELL", "list", "Supports for English learners."),
      sec(
        "other_needs",
        "Students with Other Special Needs",
        "list",
        "Check changes with the IEP team.",
      ),
      sec("formative", "Formative", "long_text", "How you will monitor.", {
        group: "Assessment",
        role: ["formative"],
      }),
      sec("summative", "Summative", "long_text", "Quizzes, tests or products."),
    ],
  },
  {
    id: "small_group_intervention",
    name: "Small-group intervention (15 to 20 minutes)",
    description:
      "A short Tier 2 or Tier 3 routine for one skill, with a note on how to check progress.",
    sections: [
      sec("skill", "Skill focus", "short_text", "The one skill today."),
      sec("objective", "Objective", "objective", "What students will do, and how well.", {
        role: ["objective"],
      }),
      sec("standard", "Standard", "standards", "The grade-level standard.", { role: ["standard"] }),
      sec("warm_up", "Warm-up and review", "list", "Quick review.", {
        minutes: 3,
        research_slot: true,
      }),
      sec("teach", "Teach the skill", "list", "Show the skill clearly.", {
        minutes: 5,
        role: ["model"],
        research_slot: true,
      }),
      sec("guided", "Guided practice", "list", "Practise together.", {
        minutes: 5,
        role: ["guided"],
        research_slot: true,
      }),
      sec("apply", "Read or write it", "list", "Use the skill in connected text.", {
        minutes: 4,
        role: ["independent"],
      }),
      sec("close", "Wrap-up", "list", "Name what they practised.", { minutes: 1 }),
      sec(
        "progress",
        "Progress-monitoring note",
        "long_text",
        "How you will check, without recording anything about one child.",
        { role: ["formative"] },
      ),
      sec(
        "early_finishers",
        "Early finishers",
        "short_text",
        "What a student does if they finish first.",
        { role: ["early_finishers"] },
      ),
    ],
  },
  {
    id: "structured_phonics",
    name: "Structured phonics routine",
    description:
      "A generic explicit-phonics lesson: review, new concept, guided practice, word work, connected text and dictation.",
    sections: [
      sec("concept", "Phonics concept", "short_text", "The sound-spelling pattern for today."),
      sec(
        "objective",
        "Objective",
        "objective",
        "What students will read or spell, and how well.",
        { role: ["objective"] },
      ),
      sec("standard", "Standard", "standards", "The standard this lesson teaches.", {
        role: ["standard"],
      }),
      sec("review", "Review", "list", "Sounds already taught.", {
        minutes: 3,
        research_slot: true,
      }),
      sec("new_concept", "Teach the new concept", "list", "Say the sound, show the spelling.", {
        minutes: 5,
        role: ["model"],
        research_slot: true,
      }),
      sec("guided_practice", "Guided practice", "list", "Read and spell words with you.", {
        minutes: 5,
        role: ["guided"],
        research_slot: true,
      }),
      sec("word_work", "Word work", "list", "Build, read and spell words.", { minutes: 5 }),
      sec("connected_text", "Connected text", "list", "A short decodable text.", {
        minutes: 7,
        role: ["independent"],
      }),
      sec("dictation", "Dictation", "list", "Words and a short sentence to write.", {
        minutes: 5,
        role: ["formative"],
      }),
      sec(
        "extension",
        "Early finishers",
        "short_text",
        "What a student does if they finish first.",
        { role: ["early_finishers"] },
      ),
    ],
  },
];
