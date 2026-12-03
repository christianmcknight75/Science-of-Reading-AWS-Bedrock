import { AskLink } from "../components/AskLink";
import { TopBar } from "../app/Shell";
import { PageHero } from "../components/PageHero";
import { Card } from "../components/ui";
import { OFFER } from "../api";
import { LibraryUpdated } from "../components/LibraryUpdated";

// What the library covers, in plain words. Every answer cites the exact passage it came from.
const AREAS: { title: string; blurb: string; ask: string }[] = [
  {
    title: "Phonemic awareness",
    blurb: "Hearing and working with the separate sounds in spoken words.",
    ask: "How should I teach phonemic awareness in kindergarten?",
  },
  {
    title: "Phonics and decoding",
    blurb: "Linking letters to sounds so children can read and spell words.",
    ask: "What does research say about explicit, systematic phonics instruction?",
  },
  {
    title: "Fluency",
    blurb: "Reading accurately, smoothly and with expression.",
    ask: "What does research say about improving reading fluency?",
  },
  {
    title: "Vocabulary",
    blurb: "Word meanings, oral language and learning words from reading.",
    ask: "What does research say about teaching vocabulary in second grade?",
  },
  {
    title: "Comprehension",
    blurb: "Understanding what is read, and building knowledge from text.",
    ask: "How can I build reading comprehension with third graders?",
  },
  {
    title: "Supporting struggling readers",
    blurb: "Intervention in small groups and extra support for English learners.",
    ask: "How should small-group intervention be set up for struggling readers in the early grades?",
  },
];

export default function Library() {
  return (
    <>
      <TopBar />
      <PageHero title="Research library">
        <p className="max-w-2xl">{OFFER}</p>
        <p className="text-sm">
          <LibraryUpdated />
        </p>
      </PageHero>
      <ul className="grid gap-[14px] sm:grid-cols-2 lg:grid-cols-3">
        {AREAS.map((a) => (
          <li key={a.title}>
            <Card as="div" interactive className="rh-rise flex h-full flex-col gap-2">
              <h2 className="font-heading text-lg font-bold tracking-[-0.01em]">{a.title}</h2>
              <p className="flex-1 text-muted">{a.blurb}</p>
              <AskLink
                text={a.ask}
                className="inline-flex min-h-target items-center font-semibold text-primary underline"
              >
                Ask about this
              </AskLink>
            </Card>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">
        Only approved, openly licensed sources are used. Every answer shows the exact passage and
        page it came from. If the library has nothing on your question, Reading Helper says so
        instead of guessing.
      </p>
    </>
  );
}
