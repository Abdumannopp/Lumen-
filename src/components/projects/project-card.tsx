import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { PRIMARY_GOALS, countryLabel, industryLabel } from "@/config/project";
import type { ProjectRecord } from "@/lib/projects/queries";
import { formatDayShort } from "@/lib/date";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ProjectActions } from "@/components/projects/project-actions";
import { cn } from "@/lib/utils";

/** The part of the goal label after the dash: "get known by the right people". */
const GOAL_FOCUS = Object.fromEntries(
  PRIMARY_GOALS.map((goal) => {
    const focus = goal.label.split("—")[1]?.trim() ?? goal.label;
    return [goal.value, focus.charAt(0).toUpperCase() + focus.slice(1)];
  }),
);

/** A soft tile colour per project, chosen from the name so it stays stable. */
const TILES = [
  "bg-primary/10 text-primary",
  "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  "bg-amber-500/12 text-amber-600 dark:text-amber-400",
];
const tileFor = (name: string) =>
  TILES[[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % TILES.length];

/**
 * One business, as a card in the projects grid.
 *
 * Every figure on it is real: "Current focus" is the project's primary goal,
 * and the bar is how much of the business profile is answered (what the AI
 * agents read), not an invented "strategy completion" number.
 */
export function ProjectCard({
  project,
  isActive,
  completion,
}: {
  project: ProjectRecord;
  isActive: boolean;
  /** Undefined for archived rows, where profile status is not actionable. */
  completion?: { percent: number; isComplete: boolean };
}) {
  const isArchived = project.archivedAt !== null;
  const profileHref =
    completion?.isComplete === false
      ? `/projects/${project.id}/onboarding`
      : `/projects/${project.id}/profile`;

  return (
    <Card
      className={cn(
        "flex h-full flex-col transition-shadow hover:shadow-md",
        isActive && "ring-2 ring-primary/25",
        isArchived && "opacity-65",
      )}
    >
      <CardContent className="flex flex-1 flex-col gap-5 p-6">
        <div className="flex items-start gap-4">
          <span
            aria-hidden="true"
            className={cn(
              "grid size-12 shrink-0 place-items-center rounded-2xl font-display text-lg font-semibold",
              tileFor(project.name),
            )}
          >
            {project.name.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-display text-lg font-semibold tracking-[-0.02em]">
              <Link
                href={`/projects/${project.id}/edit`}
                className="rounded-md transition-colors hover:text-primary"
              >
                {project.name}
              </Link>
            </h3>
            <p className="truncate text-xs text-muted-foreground">
              {industryLabel(project.industry)} · {countryLabel(project.country)}
            </p>
          </div>
        </div>

        <div className="space-y-4 border-t border-border/70 pt-4">
          <div className="space-y-1">
            <p className="text-[0.625rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              Current focus
            </p>
            <p className="text-sm font-medium">{GOAL_FOCUS[project.primaryGoal]}</p>
          </div>

          {completion && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[0.625rem] font-medium tracking-[0.12em] text-muted-foreground uppercase">
                <span>Profile completion</span>
                <span className="text-foreground tabular-nums">{completion.percent}%</span>
              </div>
              <div
                className="h-1.5 overflow-hidden rounded-full bg-secondary"
                role="img"
                aria-label={`Profile ${completion.percent}% complete`}
              >
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${completion.percent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
          {isArchived ? (
            <Badge variant="outline">Archived</Badge>
          ) : completion?.isComplete === false ? (
            <Badge variant="warning">Profile incomplete</Badge>
          ) : (
            <Badge variant="success">Active</Badge>
          )}
          <span className="text-xs text-muted-foreground">
            Updated {formatDayShort(project.updatedAt)}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4">
          {!isArchived ? (
            <Link
              href={profileHref}
              className="inline-flex items-center gap-1 rounded-md text-sm font-medium transition-colors hover:text-primary"
            >
              {completion?.isComplete === false ? "Complete profile" : "View profile"}
              <ArrowRight className="size-3.5" />
            </Link>
          ) : (
            <span />
          )}
          <ProjectActions
            projectId={project.id}
            projectName={project.name}
            isArchived={isArchived}
            isActive={isActive}
          />
        </div>
      </CardContent>
    </Card>
  );
}
