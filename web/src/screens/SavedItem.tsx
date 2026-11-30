import type { AskResult, Story } from "../api";
import { getSavedItem } from "../api";
import { TopBar } from "../app/Shell";
import { PageHero } from "../components/PageHero";
import { StoryText } from "../components/StoryText";
import { BackLink, Card, ErrorMessage } from "../components/ui";
import { useAsync } from "../lib/useAsync";
import { AnswerBody } from "./Answer";

/** A story or answer someone saved to a class, shown as it was. */
export default function SavedItem({ id }: { id: number }) {
  const { data, error, loading, retry } = useAsync(() => getSavedItem(id), `s${id}`);
  return (
    <>
      <TopBar>
        <BackLink to="/classes">My classes</BackLink>
      </TopBar>
      {loading && <p role="status">Loading…</p>}
      {error && <ErrorMessage onRetry={retry}>{error}</ErrorMessage>}
      {data?.kind === "answer" && Object.keys(data.payload).length > 0 && (
        <AnswerBody a={data.payload as unknown as AskResult} q={data.title} />
      )}
      {data?.kind === "story" && (
        <SavedStory title={data.title} story={data.payload as unknown as Story} />
      )}
      {data && Object.keys(data.payload).length === 0 && (
        <>
          <PageHero title={data.title} />
          <Card>
            <p>This saved {data.kind} has no stored text. It is a sample item.</p>
          </Card>
        </>
      )}
    </>
  );
}

function SavedStory({ title, story }: { title: string; story: Story }) {
  if (!story.words) return null;
  return (
    <>
      <PageHero title={title} />
      <Card>
        <StoryText words={story.words} known={new Set()} checks={story.checks} />
      </Card>
    </>
  );
}
