import "server-only";

import { db } from "@/lib/db";
import { requireProject } from "@/lib/auth/dal";
import {
  listMetrics,
  summarise,
  type AnalyticsSummary,
} from "@/lib/analytics/queries";

/**
 * Reports, assembled on request from what is already recorded.
 *
 * Nothing here is stored and nothing calls an AI provider: a report is a read
 * of the plan, content, campaigns, recommendations and entered metrics for one
 * project over one window. That keeps every number traceable to a row the
 * person can open, and it costs no allowance. Saved, shareable reports would
 * need a table and are not part of this step.
 */

export const REPORT_WINDOWS = [7, 30, 90] as const;
export type ReportWindow = (typeof REPORT_WINDOWS)[number];

export function parseWindow(value: string | undefined): ReportWindow {
  const days = Number(value);
  return (REPORT_WINDOWS as readonly number[]).includes(days)
    ? (days as ReportWindow)
    : 30;
}

export interface ProjectReport {
  window: { days: ReportWindow; from: Date; to: Date };
  tasks: {
    done: number;
    skipped: number;
    /** Finished work, newest first, with the outcome the person recorded. */
    recentDone: { title: string; note: string | null; at: Date }[];
    skipReasons: { reason: string; count: number }[];
  };
  content: { created: number; published: number; scheduledAhead: number };
  campaigns: {
    active: { name: string; status: string }[];
    byStatus: Record<string, number>;
  };
  recommendations: { open: number; doneInWindow: number };
  metrics: AnalyticsSummary;
}

export async function getProjectReport(
  projectId: string,
  days: ReportWindow,
): Promise<ProjectReport> {
  await requireProject(projectId);

  const to = new Date();
  const from = new Date(to.getTime() - days * 86_400_000);
  const inWindow = { gte: from, lte: to };
  const ofProject = { plan: { projectId } };

  const [
    doneTasks,
    skippedTasks,
    created,
    published,
    scheduledAhead,
    campaigns,
    openRecs,
    doneRecs,
    metricRows,
  ] = await Promise.all([
    db.marketingTask.findMany({
      where: { ...ofProject, status: "DONE", completedAt: inWindow },
      select: { title: true, completionNote: true, completedAt: true },
      orderBy: { completedAt: "desc" },
    }),
    db.marketingTask.findMany({
      where: { ...ofProject, status: "SKIPPED", skippedAt: inWindow },
      select: { skipReason: true },
    }),
    db.contentItem.count({ where: { projectId, createdAt: inWindow } }),
    db.contentItem.count({
      where: { projectId, status: "PUBLISHED", updatedAt: inWindow },
    }),
    db.contentItem.count({
      where: {
        projectId,
        status: { not: "PUBLISHED" },
        scheduledAt: { gte: to },
      },
    }),
    db.campaign.findMany({
      where: { projectId },
      select: { name: true, status: true },
      orderBy: { updatedAt: "desc" },
    }),
    db.recommendation.count({
      where: { projectId, status: { in: ["OPEN", "ACCEPTED", "IN_PROGRESS"] } },
    }),
    db.recommendation.count({
      where: { projectId, status: "DONE", updatedAt: inWindow },
    }),
    listMetrics(projectId, { from, to }),
  ]);

  const reasons = new Map<string, number>();
  for (const task of skippedTasks) {
    const reason = task.skipReason ?? "no reason given";
    reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  }

  const byStatus: Record<string, number> = {};
  for (const campaign of campaigns)
    byStatus[campaign.status] = (byStatus[campaign.status] ?? 0) + 1;

  return {
    window: { days, from, to },
    tasks: {
      done: doneTasks.length,
      skipped: skippedTasks.length,
      recentDone: doneTasks.slice(0, 6).map((task) => ({
        title: task.title,
        note: task.completionNote?.trim() || null,
        at: task.completedAt!,
      })),
      skipReasons: [...reasons.entries()]
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count),
    },
    content: { created, published, scheduledAhead },
    campaigns: {
      active: campaigns.filter((campaign) => campaign.status === "ACTIVE"),
      byStatus,
    },
    recommendations: { open: openRecs, doneInWindow: doneRecs },
    metrics: summarise(metricRows),
  };
}
