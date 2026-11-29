import * as React from "react";
import { cn } from "@/lib/utils";

export interface SummaryStat {
  label: string;
  value: React.ReactNode;
}

/**
 * The soft summary card that opens a page in the design concepts: a short
 * headline on the left and a few real counts on the right. It only ever shows
 * numbers it is given; it has no placeholder figures of its own.
 */
export function SummaryBand({
  eyebrow,
  headline,
  description,
  stats = [],
  className,
}: {
  eyebrow: string;
  headline: string;
  description?: string;
  stats?: SummaryStat[];
  className?: string;
}) {
  return (
    <section
      className={cn(
        "grid gap-6 rounded-3xl border border-border/70 bg-[linear-gradient(110deg,color-mix(in_oklab,var(--secondary)_85%,transparent),color-mix(in_oklab,var(--accent)_70%,transparent))] p-6 sm:p-8 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:items-center",
        className,
      )}
    >
      <div className="space-y-2">
        <p className="text-[0.6875rem] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
          {eyebrow}
        </p>
        <h2 className="text-xl font-semibold tracking-[-0.03em] sm:text-2xl">{headline}</h2>
        {description && <p className="text-sm leading-6 text-muted-foreground">{description}</p>}
      </div>
      {stats.length > 0 && (
        <dl className="grid grid-cols-3 gap-4 md:border-l md:border-border/70 md:pl-8">
          {stats.map((stat) => (
            <div key={stat.label} className="space-y-1.5">
              <dt className="text-[0.625rem] font-medium tracking-[0.12em] text-muted-foreground uppercase">
                {stat.label}
              </dt>
              <dd className="font-display text-3xl font-semibold tabular-nums">{stat.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
