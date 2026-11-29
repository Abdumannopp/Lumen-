import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Compass,
  HelpCircle,
  Layers,
  PenLine,
  Sparkles,
} from "lucide-react";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { GenerateStrategyButton } from "@/components/strategy/generate-button";
import { SectionEditor } from "@/components/strategy/section-editor";
import { VersionList } from "@/components/strategy/version-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { sectionTitle } from "@/lib/strategy/agent";
import { channelLabel } from "@/config/business-profile";
import { industryLabel } from "@/config/project";
import { getStrategy } from "@/lib/strategy/queries";
import { getBusinessContext } from "@/lib/business-profile/queries";
import { countProjects, getActiveProject } from "@/lib/projects/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Strategy",
};

/**
 * ATLAS — marketing strategy.
 *
 * Generation is gated on a complete business profile rather than allowed to
 * proceed on thin context. A strategy written from three known facts would look
 * exactly as authoritative as one written from twenty, which is the failure this
 * product must not have.
 */
export default async function StrategyPage() {
  const [project, counts] = await Promise.all([
    getActiveProject(),
    countProjects(),
  ]);

  if (counts.total === 0) redirect("/onboarding");

  if (!project) {
    return (
      <div className="space-y-8">
        <PageHeader eyebrow="Strategy" title="Strategy" />
        <EmptyState
          icon={<Layers className="size-5" />}
          title="No active project"
          description="A strategy belongs to one business. Select or restore a project first."
          action={
            <Button asChild>
              <Link href="/projects">Manage projects</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const [context, strategy] = await Promise.all([
    getBusinessContext(project.id),
    getStrategy(project.id),
  ]);

  const profileComplete = context?.completion.isComplete ?? false;
  const current = strategy?.current ?? null;

  const business = context?.business ?? null;
  const sections = current?.body.sections ?? [];
  const edited = sections.filter(
    (section) => section.source === "edited",
  ).length;

  return (
    <div className={current ? "space-y-8" : "mx-auto max-w-3xl space-y-8"}>
      <PageHeader
        eyebrow={project.name}
        title="Marketing strategy"
        description="Positioning, messaging, channels and priorities for this business."
        actions={
          profileComplete ? (
            <GenerateStrategyButton
              projectId={project.id}
              hasExisting={Boolean(current)}
            />
          ) : (
            <Badge variant="warning">Profile incomplete</Badge>
          )
        }
      />

      {!profileComplete && (
        <EmptyState
          icon={<Compass className="size-5" />}
          title="Finish the business profile first"
          description="ATLAS writes from what it knows about this business. With an incomplete profile it would produce advice that fits any company — which is worse than none."
          action={
            <Button asChild>
              <Link href={`/projects/${project.id}/onboarding`}>
                Complete the profile
              </Link>
            </Button>
          }
        />
      )}

      {profileComplete && !current && (
        <EmptyState
          icon={<Compass className="size-5" />}
          title="No strategy yet"
          description="ATLAS reads this project's profile and writes fourteen sections — positioning, messaging, channels, priorities. You can edit every one afterwards."
          action={
            <GenerateStrategyButton
              projectId={project.id}
              hasExisting={false}
            />
          }
        />
      )}

      {current && (
        <>
          <section className="flex flex-col gap-5 rounded-3xl border border-border/70 bg-[linear-gradient(110deg,color-mix(in_oklab,var(--secondary)_85%,transparent),color-mix(in_oklab,var(--accent)_70%,transparent))] p-6 sm:flex-row sm:items-center sm:p-8">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-surface text-primary shadow-sm">
              <Sparkles className="size-5" />
            </span>
            <div className="min-w-0 flex-1 space-y-1.5">
              <h2 className="text-xl font-semibold tracking-[-0.03em]">
                Your growth direction, in {sections.length} sections
              </h2>
              <p className="text-sm leading-6 text-muted-foreground">
                ATLAS wrote this from the business profile.{" "}
                {edited > 0
                  ? `You have edited ${edited} of ${sections.length} sections.`
                  : "Every section can be edited."}{" "}
                {current.body.assumptions.length > 0
                  ? `${current.body.assumptions.length} ${current.body.assumptions.length === 1 ? "assumption is" : "assumptions are"} waiting for you to confirm or correct.`
                  : ""}
              </p>
            </div>
            {current.body.assumptions.length > 0 && (
              <Button asChild variant="outline">
                <a href="#assumptions">Review assumptions</a>
              </Button>
            )}
          </section>

          <div className="grid gap-6 xl:grid-cols-[15rem_minmax(0,1fr)_17rem]">
            <nav aria-label="Strategy outline" className="hidden xl:block">
              <div className="sticky top-24 space-y-3 rounded-3xl border border-border/70 bg-card p-4">
                <div className="px-2">
                  <p className="font-display font-semibold">Strategy outline</p>
                  <p className="text-xs text-muted-foreground">
                    {sections.length} sections · {edited} edited
                  </p>
                </div>
                <ol className="space-y-0.5">
                  {sections.map((section) => (
                    <li key={section.key}>
                      <a
                        href={`#section-${section.key}`}
                        className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        {section.source === "edited" ? (
                          <PenLine
                            className="size-3.5 shrink-0 text-primary"
                            aria-label="Edited by you"
                          />
                        ) : (
                          <Check
                            className="size-3.5 shrink-0 text-success"
                            aria-label="Written by ATLAS"
                          />
                        )}
                        <span className="truncate">
                          {sectionTitle(section.key)}
                        </span>
                      </a>
                    </li>
                  ))}
                </ol>
              </div>
            </nav>

            <div className="min-w-0 space-y-6">
              <div className="space-y-4">
                {current.body.sections.map((section) => (
                  <div
                    key={section.key}
                    id={`section-${section.key}`}
                    className="scroll-mt-24"
                  >
                    <SectionEditor
                      projectId={project.id}
                      sectionKey={section.key}
                      title={sectionTitle(section.key)}
                      content={section.content}
                      source={section.source}
                    />
                  </div>
                ))}
              </div>

              <VersionList
                projectId={project.id}
                currentId={current.id}
                versions={(strategy?.versions ?? []).map((version) => ({
                  id: version.id,
                  version: version.version,
                  note: version.note,
                  createdAt: version.createdAt.toISOString(),
                }))}
              />
            </div>

            <aside aria-label="Strategy context" className="space-y-4">
              {business && (
                <div className="space-y-4 rounded-3xl border border-border/70 bg-card p-5">
                  <div>
                    <p className="font-display font-semibold">
                      Strategy context
                    </p>
                    <p className="text-xs text-muted-foreground">
                      The business inputs this strategy was written from
                    </p>
                  </div>
                  <div className="rounded-2xl bg-muted/60 p-3">
                    <p className="text-[0.625rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                      Business
                    </p>
                    <p className="mt-1 text-sm font-medium">{business.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {industryLabel(business.industry)}
                    </p>
                  </div>
                  {business.targetCustomers && (
                    <div className="rounded-2xl bg-muted/60 p-3">
                      <p className="text-[0.625rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                        Primary audience
                      </p>
                      <p className="mt-1 text-sm">{business.targetCustomers}</p>
                    </div>
                  )}
                  {business.currentMarketingChannels.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[0.625rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                        Channels you use now
                      </p>
                      <ul className="flex flex-wrap gap-1.5">
                        {business.currentMarketingChannels.map((channel) => (
                          <li key={channel}>
                            <Badge variant="outline">
                              {channelLabel(channel)}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <Button asChild variant="ghost" size="sm" className="w-full">
                    <Link href={`/projects/${project.id}/profile`}>
                      Edit business profile
                      <ArrowUpRight />
                    </Link>
                  </Button>
                </div>
              )}

              {current.body.assumptions.length > 0 && (
                <Card id="assumptions">
                  <CardContent className="space-y-2 p-5">
                    <p className="flex items-center gap-1.5 font-mono text-[0.625rem] tracking-[0.18em] text-warning uppercase">
                      <AlertTriangle className="size-3" />
                      Assumptions — confirm or correct these
                    </p>
                    <ul className="space-y-1">
                      {current.body.assumptions.map((assumption) => (
                        <li
                          key={assumption}
                          className="text-xs leading-relaxed text-muted-foreground"
                        >
                          {assumption}
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}

              {current.body.missingInformation.length > 0 && (
                <Card>
                  <CardContent className="space-y-2 p-5">
                    <p className="flex items-center gap-1.5 font-mono text-[0.625rem] tracking-[0.18em] text-muted-foreground uppercase">
                      <HelpCircle className="size-3" />
                      This would sharpen the strategy
                    </p>
                    <ul className="space-y-1">
                      {current.body.missingInformation.map((item) => (
                        <li
                          key={item}
                          className="text-xs leading-relaxed text-muted-foreground"
                        >
                          {item}
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
