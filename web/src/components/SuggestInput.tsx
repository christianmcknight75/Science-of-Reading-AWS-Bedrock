import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";

/**
 * A text field with a list of suggestions in the app's own style (the browser's built-in
 * datalist popup is dark on some systems and can't be styled). Free text is still allowed.
 * Keyboard: arrow keys move through the list, Enter picks, Escape closes.
 */
export function SuggestInput({
  id,
  value,
  onChange,
  options,
  listLabel = "Suggestions",
  className,
  ...rest
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  listLabel?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "id" | "list">) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const blurTimer = useRef<number | undefined>(undefined);
  const q = value.trim().toLowerCase();
  const shown = options.filter((o) => o.toLowerCase().includes(q) && o.toLowerCase() !== q);
  const showList = open && shown.length > 0;
  const listId = `${id}-options`;

  useEffect(() => {
    if (showList && active >= 0) {
      document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: "nearest" });
    }
  }, [active, showList, id]);
  useEffect(() => () => window.clearTimeout(blurTimer.current), []);

  function choose(v: string) {
    onChange(v);
    setOpen(false);
    setActive(-1);
  }

  return (
    <div className="relative">
      <input
        {...rest}
        id={id}
        value={value}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={showList ? listId : undefined}
        aria-activedescendant={showList && active >= 0 ? `${id}-option-${active}` : undefined}
        className={className}
        onChange={(e) => {
          onChange(e.target.value);
          setActive(-1);
          setOpen(true);
        }}
        onFocus={() => {
          window.clearTimeout(blurTimer.current);
          setOpen(true);
        }}
        onBlur={() => {
          // Let a click on an option finish before the list goes away.
          blurTimer.current = window.setTimeout(() => {
            setOpen(false);
            setActive(-1);
          }, 150);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && shown.length) {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(i + 1, shown.length - 1));
          } else if (e.key === "ArrowUp" && shown.length) {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && showList && active >= 0) {
            e.preventDefault();
            choose(shown[active]);
          } else if (e.key === "Escape" && open) {
            e.preventDefault();
            setOpen(false);
            setActive(-1);
          }
        }}
      />
      {showList && (
        <div className="absolute left-0 right-0 z-30 mt-2 rounded-card bg-surface p-2 shadow-lift">
          <ul
            id={listId}
            role="listbox"
            aria-label={listLabel}
            className="max-h-60 overflow-y-auto"
          >
            {shown.map((o, i) => (
              <li
                key={o}
                id={`${id}-option-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(o)}
                onMouseEnter={() => setActive(i)}
                className={`flex min-h-target cursor-pointer items-center rounded-row px-3 py-2 text-sm font-semibold ${i === active ? "bg-tint text-primary" : "text-ink hover:bg-tint"}`}
              >
                {o}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
