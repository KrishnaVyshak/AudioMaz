import type { ReactNode } from "react";

export function PageHeader({
  title,
  description,
  actions,
  actionsPosition = "end",
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** "end": beside the title on the right. "below": in a row under the description. */
  actionsPosition?: "end" | "below";
}) {
  if (actionsPosition === "below") {
    return (
      <header className="px-8 pt-2 pb-5">
        <h1 className="type-h1 text-[2rem] font-semibold">{title}</h1>
        {description && <p className="mt-1.5 max-w-xl text-sm text-muted-foreground">{description}</p>}
        {actions && <div className="mt-4 flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
    );
  }

  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 px-8 pt-2 pb-5">
      <div className="min-w-0">
        <h1 className="type-h1 text-[2rem] font-semibold">{title}</h1>
        {description && <p className="mt-1.5 max-w-xl text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="mt-2">
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
  </div>  </header>
  );
}
