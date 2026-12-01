import type { ReactNode } from "react";
import { href, navigate } from "../app/router";
import { startAsk } from "../lib/pendingAsk";

/** A link that asks a ready-made question. The words stay out of the address (see pendingAsk). */
export function AskLink({
  text,
  className,
  children,
}: {
  text: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href("/ask")}
      className={className}
      onClick={(e) => {
        e.preventDefault();
        navigate("/ask", { r: startAsk(text) });
      }}
    >
      {children}
    </a>
  );
}
