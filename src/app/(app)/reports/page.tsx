import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  CheckCircle2,
  FileText,
  Layers,
  Megaphone,
  PenLine,
  Sparkles,
} from "lucide-react";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { skipReasonLabel } from "@/config/weekly-plan";
import { channelLabel } from "@/config/business-profile";
import { formatDayShort } from "@/lib/date";
import { formatMoney, formatNumber } from "@/lib/analytics/metrics";
import { countProjects, getActiveProject } from "@/lib/projects/queries";
import {
  REPORT_WINDOWS,
  getProjectReport,
  parseWindow,
  type ProjectReport,
} from "@/lib/reports/queries";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Reports",
};

const VIEWS = [
  {
    key: "summary",
    label: "Weekly performance",
    hint: "A quick pulse on your marketing",
    icon: Sparkles,
  },
  {
    key: "content",
    label: "Content & channels",
    hint: "What was made and where it ran",
    icon: PenLine,
  },
  {
    key: "campaigns",
    label: "Campaign recap",
    hint: "Goals, status and results",
    icon: Megaphone,
  },
] as const;
type ViewKey = (typeof VIEWS)[number]["key"];

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-muted/60 px-4 py-3">
      <p className="text-[0.625rem] font-medium tracking-[0.12em] text-muted-foreground uppercase">
        {label}
      </p>
      <p className="mt-1 font-display text-xl font-semibold tabular-nums">
        {value}
      </p>
    </div>
  );
}

/** One plain sentence built from the numbers, never from a model. */
function summarySentence(report: ProjectReport, name: string): string {
  const { tasks, content, recommendations } = report;
  if (tasks.done + content.published + recommendations.doneInWindow === 0) {
    return `Nothing was marked done for ${name} in this period yet. The plan and records are ready when you are.`;
  }
  const parts = [
    tasks.done > 0 &&
      `${tasks.done} planned ${tasks.done === 1 ? "task" : "tasks"} finished`,
    content.published > 0 &&
      `${content.published} ${content.published === 1 ? "piece" : "pieces"} of content published`,
    recommendations.doneInWindow > 0 &&
      `${recommendations.doneInWindow} growth ${recommendations.doneInWindow === 1 ? "action" : "actions"} completed`,
  ].filter(Boolean);
  return `In this period ${name} had ${parts.join(", ")}.`;
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; view?: string }>;
}) {
  const [project, counts] = await Promise.all([
    getActiveProject(),
    countProjects(),
  ]);

  if (counts.total === 0) redirect("/onboarding");

  if (!project) {
    return (
      <div className="space-y-8">
        <PageHeader eyebrow="Reports" title="Reports" />
        <EmptyState
          icon={<Layers className="size-5" />}
          title="No active project"
          description="A report covers one business. Select or restore a project first."
          action={
            <Button asChild>
              <Link href="/projects">Manage projects</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const params = await searchParams;
  const days = parseWindow(params.days);
  const view: ViewKey = VIEWS.some((item) => item.key === params.view)
    ? (params.view as ViewKey)
    : "summary";
  const report = await getProjectReport(project.id, days);
  const { metrics } = report;
  const hasMetrics = metrics.rowCount > 0 && !metrics.mixedCurrency;
  const topSkip = report.tasks.skipReasons[0];

  const href = (next: { days?: number; view?: string }) =>
    `/reports?days=${next.days ?? days}&view=${next.view ?? view}`;

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        eyebrow={project.name}
        title="Reports"
        description="Clear updates on what happened, built from what Lumen has recorded. No AI, no guesses."
        actions={
          <div
            className="flex rounded-xl border border-border/70 bg-muted/60 p-1"
            role="group"
            aria-label="Report period"
          >
            {REPORT_WINDOWS.map((option) => (
              <Link
                key={option}
                href={href({ days: option })}
                aria-current={option === days ? "true" : undefined}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-sm transition-colors",
                  option === days
                    ? "bg-surface font-medium shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option} days
              </Link>
            ))}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="space-y-5 rounded-3xl border border-border/70 bg-card p-6 shadow-sm sm:p-8">
          <div className="space-y-1 border-b border-border/70 pb-5">
            <h2 className="font-display text-xl font-semibold tracking-[-0.02em]">
              Marketing summary
            </h2>
            <p className="text-sm text-muted-foreground">
              {formatDayShort(report.window.from)} –{" "}
              {formatDayShort(report.window.to)} · Prepared for {project.name}
            </p>
          </div>
          <div className="space-y-2">
            <p className="text-[0.625rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              Summary
            </p>
            <p className="text-[0.9375rem] leading-7">
              {summarySentence(report, project.name)}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Tasks done" value={report.tasks.done} />
            <Stat label="Content published" value={report.content.published} />
            <Stat
              label="Growth actions done"
              value={report.recommendations.doneInWindow}
            />
            <Stat
              label={
                hasMetrics && metrics.totals.leads !== null
                  ? "Leads recorded"
                  : "Tasks skipped"
              }
              value={
                hasMetrics && metrics.totals.leads !== null
                  ? formatNumber(metrics.totals.leads)
                  : report.tasks.skipped
              }
            />
          </div>
        </section>

        <aside className="space-y-4 rounded-3xl border border-primary/20 bg-primary/5 p-6">
          <h2 className="flex items-center gap-2 font-display font-semibold">
            <span className="grid size-7 place-items-center rounded-full bg-primary/15 text-primary">
              <CheckCircle2 className="size-4" />
            </span>
            Worth knowing
          </h2>
          <div className="space-y-1">
            <p className="text-sm font-medium">What held you back</p>
            <p className="text-sm leading-6 text-muted-foreground">
              {topSkip
                ? `Most skipped work was "${skipReasonLabel(topSkip.reason)}" (${topSkip.count}×). The next plan reads this.`
                : "Nothing was skipped in this period."}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium">What to do next</p>
            <p className="text-sm leading-6 text-muted-foreground">
              {report.recommendations.open > 0
                ? `${report.recommendations.open} growth ${report.recommendations.open === 1 ? "action is" : "actions are"} open.`
                : "No open growth actions. Ask ASCEND for the next ones."}{" "}
              <Link
                href={report.recommendations.open > 0 ? "/growth" : "/plan"}
                className="font-medium text-primary hover:underline"
              >
                {report.recommendations.open > 0
                  ? "Open Growth"
                  : "Open this week's plan"}
              </Link>
            </p>
          </div>
          <p className="border-t border-primary/15 pt-3 text-xs text-muted-foreground">
            Counted from this project&apos;s records. Nothing here is estimated
            by AI.
          </p>
        </aside>
      </div>

      <nav aria-label="Report type" className="grid gap-3 md:grid-cols-3">
        {VIEWS.map((item) => {
          const Icon = item.icon;
          const active = item.key === view;
          return (
            <Link
              key={item.key}
              href={href({ view: item.key })}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-2xl border bg-card p-4 transition-colors",
                active
                  ? "border-primary/40 ring-2 ring-primary/15"
                  : "border-border/70 hover:border-primary/30",
              )}
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                <Icon className="size-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">
                  {item.label}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {item.hint}
                </span>
              </span>
            </Link>
          );
        })}
      </nav>

      {view === "summary" && (
        <section className="grid gap-6 md:grid-cols-2">
          <div className="space-y-4 rounded-3xl border border-border/70 bg-card p-6">
            <h3 className="font-display font-semibold">Finished work</h3>
            {report.tasks.recentDone.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No plan tasks were marked done in this period.
              </p>
            ) : (
              <ul className="divide-y divide-border/70">
                {report.tasks.recentDone.map((task) => (
                  <li
                    key={`${task.title}-${task.at.toISOString()}`}
                    className="space-y-1 py-3 first:pt-0"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-sm font-medium">{task.title}</p>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {formatDayShort(task.at)}
                      </span>
                    </div>
                    {task.note && (
                      <p className="text-xs leading-5 text-muted-foreground">
                        Outcome: {task.note}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="space-y-4 rounded-3xl border border-border/70 bg-card p-6">
            <h3 className="font-display font-semibold">Skipped, and why</h3>
            {report.tasks.skipReasons.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing was skipped in this period.
              </p>
            ) : (
              <ul className="space-y-2">
                {report.tasks.skipReasons.map((item) => (
                  <li
                    key={item.reason}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span>{skipReasonLabel(item.reason)}</span>
                    <Badge variant="outline">{item.count}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {view === "content" && (
        <section className="space-y-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat label="Created" value={report.content.created} />
            <Stat label="Published" value={report.content.published} />
            <Stat
              label="Scheduled ahead"
              value={report.content.scheduledAhead}
            />
          </div>
          <div className="space-y-4 rounded-3xl border border-border/70 bg-card p-6">
            <h3 className="font-display font-semibold">
              Channels, from the numbers you entered
            </h3>
            {!hasMetrics ? (
              <p className="text-sm text-muted-foreground">
                {metrics.mixedCurrency
                  ? "The entered rows use more than one currency, so they are not added together."
                  : "No performance rows were entered for this period."}{" "}
                <Link
                  href="/analytics"
                  className="font-medium text-primary hover:underline"
                >
                  Open Analytics
                </Link>
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[32rem] text-sm">
                  <thead>
                    <tr className="text-left text-[0.625rem] tracking-[0.12em] text-muted-foreground uppercase">
                      <th className="pb-2 font-medium">Channel</th>
                      <th className="pb-2 text-right font-medium">Spend</th>
                      <th className="pb-2 text-right font-medium">Clicks</th>
                      <th className="pb-2 text-right font-medium">Leads</th>
                      <th className="pb-2 text-right font-medium">Customers</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {metrics.byChannel.map((row) => (
                      <tr key={row.label}>
                        <td className="py-2.5 font-medium">{channelLabel(row.label)}</td>
                        <td className="py-2.5 text-right tabular-nums">
                          {formatMoney(row.totals.spend, metrics.currency)}
                        </td>
                        <td className="py-2.5 text-right tabular-nums">
                          {formatNumber(row.totals.clicks)}
                        </td>
                        <td className="py-2.5 text-right tabular-nums">
                          {formatNumber(row.totals.leads)}
                        </td>
                        <td className="py-2.5 text-right tabular-nums">
                          {formatNumber(row.totals.customers)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {view === "campaigns" && (
        <section className="grid gap-6 md:grid-cols-2">
          <div className="space-y-4 rounded-3xl border border-border/70 bg-card p-6">
            <h3 className="font-display font-semibold">Campaigns by status</h3>
            {Object.keys(report.campaigns.byStatus).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No campaigns yet.{" "}
                <Link
                  href="/campaigns"
                  className="font-medium text-primary hover:underline"
                >
                  Plan one
                </Link>
              </p>
            ) : (
              <ul className="space-y-2">
                {Object.entries(report.campaigns.byStatus).map(
                  ([status, count]) => (
                    <li
                      key={status}
                      className="flex items-center justify-between text-sm"
                    >
                      <span className="capitalize">{status.toLowerCase()}</span>
                      <Badge variant="outline">{count}</Badge>
                    </li>
                  ),
                )}
              </ul>
            )}
          </div>
          <div className="space-y-4 rounded-3xl border border-border/70 bg-card p-6">
            <h3 className="font-display font-semibold">Running now</h3>
            {report.campaigns.active.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No campaign is marked active.
              </p>
            ) : (
              <ul className="space-y-2">
                {report.campaigns.active.map((campaign) => (
                  <li
                    key={campaign.name}
                    className="flex items-center gap-2 text-sm"
                  >
                    <FileText className="size-4 text-primary" />
                    {campaign.name}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
