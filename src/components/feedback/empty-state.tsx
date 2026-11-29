import * as React from "react";
import { cn } from "@/lib/utils";

export interface EmptyStateProps extends React.ComponentProps<"div"> {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  /** The action that resolves the emptiness — an empty screen invites work. */
  action?: React.ReactNode;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  ...props
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-5 rounded-3xl border border-border/70 bg-card px-8 py-12 text-center shadow-sm",
        className,
      )}
      {...props}
    >
      {icon && (
        // The soft illustrated tile from the design concepts: a pale gradient
        // panel holding the icon, so an empty page reads as "ready", not broken.
        <span
          aria-hidden="true"
          className="relative grid h-28 w-40 place-items-center rounded-3xl bg-[linear-gradient(135deg,color-mix(in_oklab,var(--secondary)_95%,transparent),color-mix(in_oklab,var(--accent)_85%,transparent))]"
        >
          <span className="absolute top-4 left-5 size-2.5 rounded-full bg-primary/25" />
          <span className="absolute right-6 bottom-5 size-2 rounded-full bg-sky-400/40" />
          <span className="grid size-14 place-items-center rounded-2xl bg-surface text-primary shadow-md [&_svg]:size-6">
            {icon}
          </span>
        </span>
      )}
      <div className="space-y-1.5">
        <h3 className="font-display text-lg font-semibold tracking-[-0.02em]">{title}</h3>
        {description && (
          <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}
