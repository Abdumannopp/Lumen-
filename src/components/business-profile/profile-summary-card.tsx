import { LogoMark } from "@/components/brand/logo";
import { countryLabel, industryLabel } from "@/config/project";
import { cn } from "@/lib/utils";

/**
 * The left-hand card on the profile and onboarding pages in the design
 * concepts: who the business is and how much of its profile is answered.
 * Static, with no forms, so it adds nothing to the page's Server Action order.
 */
export function ProfileSummaryCard({
  name,
  industry,
  country,
  website,
  description,
  percent,
  complete,
  variant = "profile",
}: {
  name: string;
  industry: string;
  country: string;
  website?: string | null;
  description?: string | null;
  percent: number;
  complete: boolean;
  variant?: "profile" | "onboarding";
}) {
  return (
    <aside className="overflow-hidden rounded-3xl border border-border/70 bg-card shadow-sm lg:sticky lg:top-24">
      <div className="relative h-32 bg-[linear-gradient(120deg,color-mix(in_oklab,var(--secondary)_95%,transparent),color-mix(in_oklab,var(--accent)_80%,transparent))]">
        <span className="absolute -bottom-8 left-6 grid size-16 place-items-center rounded-2xl bg-surface shadow-md">
          <LogoMark className="size-9" />
        </span>
      </div>
      <div className="space-y-5 p-6 pt-12">
        {variant === "onboarding" ? (
          <div className="space-y-2">
            <h2 className="text-2xl leading-tight font-semibold tracking-[-0.03em]">
              Let&apos;s make your marketing feel more intentional.
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              A little context helps Lumen turn your goals into a clearer weekly
              plan and more useful ideas. You can refine every answer later.
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-[-0.02em]">{name}</h2>
            <p className="text-sm text-muted-foreground">
              {industryLabel(industry)} · {countryLabel(country)}
            </p>
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold",
                complete
                  ? "bg-success/12 text-success"
                  : "bg-warning/12 text-warning",
              )}
            >
              <span className="size-1.5 rounded-full bg-current" />
              Profile {percent}%
            </span>
            <span className="text-muted-foreground">
              {complete ? "Complete" : "In progress"}
            </span>
          </div>
          <div
            className="h-1.5 overflow-hidden rounded-full bg-secondary"
            role="img"
            aria-label={`Profile ${percent}% complete`}
          >
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>

        {variant === "profile" && (description || website) && (
          <dl className="space-y-4 border-t border-border/70 pt-5 text-sm">
            {description && (
              <div className="space-y-1">
                <dt className="text-[0.625rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                  About
                </dt>
                <dd className="leading-6">{description}</dd>
              </div>
            )}
            {website && (
              <div className="space-y-1">
                <dt className="text-[0.625rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                  Website
                </dt>
                <dd className="truncate font-medium">
                  {website.replace(/^https?:\/\//, "")}
                </dd>
              </div>
            )}
          </dl>
        )}

        <p className="border-t border-border/70 pt-4 text-xs leading-5 text-muted-foreground">
          {variant === "onboarding"
            ? "Your answers stay in this workspace. Only Lumen's AI agents read them, to tailor your plan."
            : "These details are what Lumen's AI agents read before every recommendation."}
        </p>
      </div>
    </aside>
  );
}
