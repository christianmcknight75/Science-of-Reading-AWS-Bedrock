import { useEffect, useState } from "react";
import { getGradeTopics, type Grade, type Topic } from "../api";

const GRADES: Grade[] = ["K", "1", "2", "3"];
let cache: Record<Grade, Topic[]> | null = null;

/** The typical topics for every grade, loaded once. `name(grade, key)` turns a skill key into words. */
export function useTopics() {
  const [byGrade, setByGrade] = useState<Record<Grade, Topic[]> | null>(cache);
  useEffect(() => {
    if (cache) return;
    Promise.all(GRADES.map((g) => getGradeTopics(g).then((r) => r.topics))).then(
      (all) => {
        cache = Object.fromEntries(GRADES.map((g, i) => [g, all[i]])) as Record<Grade, Topic[]>;
        setByGrade(cache);
      },
      () => undefined,
    );
  }, []);
  const name = (grade: Grade, key: string) =>
    byGrade?.[grade].find((t) => t.id === key)?.name ?? key;
  return { byGrade, name };
}

export const gradeLabel = (g: Grade) => (g === "K" ? "Kindergarten" : `Grade ${g}`);
export const COLOR_ORDER = ["sky", "butter", "coral", "mint", "violet", "navy"] as const;
