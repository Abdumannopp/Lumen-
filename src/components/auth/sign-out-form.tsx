import { LogOut } from "lucide-react";

/**
 * Sign out.
 *
 * A plain HTML form posting to `/logout`, with no Server Action behind it —
 * both halves of that are deliberate. The form makes signing out an act rather
 * than something any prefetch can trigger; the absence of a Server Action keeps
 * this out of the page's action numbering, so adding account chrome does not
 * quietly renumber the action fields of the forms below it.
 *
 * Works with JavaScript switched off, and adds nothing to the client bundle.
 */
export function SignOutForm({ email, role }: { email: string; role?: "OWNER" | "MEMBER" }) {
  const initials = email.slice(0, 2).toUpperCase();

  return (
    <form method="post" action="/logout" className="flex items-center gap-2">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/12 text-xs font-semibold text-primary"
        >
          {initials}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">{email}</p>
          {role && (
            <p className="text-xs text-muted-foreground">{role === "OWNER" ? "Owner" : "Member"}</p>
          )}
        </div>
      </div>
      <button
        type="submit"
        aria-label="Sign out"
        title="Sign out"
        className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <LogOut className="size-4" />
      </button>
    </form>
  );
}
