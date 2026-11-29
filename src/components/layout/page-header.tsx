import * as React from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps extends React.ComponentProps<"header"> { eyebrow?: string; title: string; description?: string; actions?: React.ReactNode; }

/**
 * Page title block. The eyebrow reads as a quiet breadcrumb (which business or
 * area this is) and the title carries the weight, as in the design concepts.
 */
function PageHeader({ eyebrow, title, description, actions, className, ...props }: PageHeaderProps) {
  return <header className={cn("flex flex-col gap-6 md:flex-row md:items-end md:justify-between", className)} {...props}>
    <div className="space-y-2">
      {eyebrow && <p className="text-[0.8125rem] font-medium text-muted-foreground">{eyebrow}</p>}
      <h1 className="text-3xl leading-tight font-semibold tracking-[-0.035em] sm:text-[2.25rem]">{title}</h1>
      {description && <p className="max-w-2xl text-[0.9375rem] leading-6 text-muted-foreground">{description}</p>}
    </div>
    {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
  </header>;
}
export { PageHeader };
