import { useCurrentClass, gradeName } from "../lib/currentClass";
import { GroupMarker } from "./GroupMarker";

/** "Planning for: Grade 2 Homeroom". Answers, plans and activities are written for this class. */
export function ClassSwitcher() {
  const { classes, current, setCurrent } = useCurrentClass();
  if (!classes?.length || !current) return null;
  return (
    <label className="flex min-h-target items-center gap-2 rounded-row px-2 text-sm font-semibold">
      <GroupMarker color={current.color} />
      <span className="sr-only">Class for answers, plans and activities</span>
      <select
        value={current.id}
        onChange={(e) => setCurrent(Number(e.target.value))}
        className="min-h-target max-w-[220px] rounded-row bg-transparent pr-2 font-semibold"
      >
        {classes.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} ({gradeName(c.grade)})
          </option>
        ))}
      </select>
    </label>
  );
}
