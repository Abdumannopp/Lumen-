import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { SettingsWorkspace } from "@/components/settings/settings-workspace";
import { getAiStatus, getDataStats, getSettings } from "@/lib/settings/queries";
import { getUsageSummary } from "@/lib/usage/queries";
import { UsagePanel } from "@/components/settings/usage-panel";
import { SummaryBand } from "@/components/layout/summary-band";
import { PLAN } from "@/config/billing";
import { TRIAL_AI_RUNS } from "@/config/usage";
import { BillingPanel } from "@/components/settings/billing-panel";
import { getBillingState } from "@/lib/billing/queries";
import { listProjects } from "@/lib/projects/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Settings",
};

/**
 * Local settings.
 *
 * Not scoped to a project — these are properties of the install, so unlike
 * every other page it works with no project selected.
 */
export default async function SettingsPage() {
  const [settings, projects, ai, stats, usage, billing] = await Promise.all([
    getSettings(),
    listProjects({ includeArchived: true }),
    getAiStatus(),
    getDataStats(),
    getUsageSummary(),
    getBillingState(),
  ]);

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader
        eyebrow="This install"
        title="Settings"
        description="Your plan, AI usage and configuration, defaults, your data, and backups."
      />

      <SummaryBand
        eyebrow={usage.allowance.plan === "trial" ? "Free trial" : "Current plan"}
        headline={
          usage.allowance.plan === "trial"
            ? `Try Lumen with ${TRIAL_AI_RUNS} AI actions, once.`
            : `Lumen · renews ${usage.allowance.periodEnd.toISOString().slice(0, 10)}`
        }
        description={
          usage.allowance.plan === "trial"
            ? `The trial does not renew. Subscribe below to get ${PLAN.aiRuns} AI actions every month.`
            : `${PLAN.aiRuns} AI actions every billing period. Manage payment and invoices in the billing section below.`
        }
        stats={[
          { label: "AI actions used", value: usage.allowance.used },
          { label: "Remaining", value: usage.allowance.remaining },
          { label: "Allowance", value: usage.allowance.limit },
        ]}
      />

      <SettingsWorkspace
        settings={settings}
        projects={projects.map((project) => ({ id: project.id, name: project.name }))}
        ai={ai}
        stats={stats}
        usagePanel={<UsagePanel usage={usage} />}
        billingPanel={<BillingPanel billing={billing} />}
      />
    </div>
  );
}
