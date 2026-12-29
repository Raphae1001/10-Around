import { ReactNode } from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { ChevronLeft, type LucideIcon } from "lucide-react";
import { navigateBack } from "@/lib/navigate-back";
import { buttonVariants, type ButtonSize, type ButtonVariant } from "@/components/ui/button";

/**
 * Button classes for raw <button>, <Link> or <a> elements — same recipes as <Button>.
 *   btn("primary", "lg")            full-width CTA (add "w-full")
 *   btn("secondary", "md")          pair / dialog / inline action
 *   btn("tertiary", "md")           accent text action, 44pt hit area
 *   btn("destructive-soft", "lg")   Delete account / Report / Block entry
 *   btn("icon", "icon")             44pt round header button
 */
export function btn(
  variant: ButtonVariant = "primary",
  size: ButtonSize = "md",
  className?: string,
): string {
  return buttonVariants({ variant, size, className });
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center gap-3 py-10 rounded-2xl bg-surface shadow-soft">
      <div className="h-14 w-14 rounded-full bg-surface-muted text-ink-soft flex items-center justify-center">
        <Icon className="h-7 w-7" />
      </div>
      <div className="space-y-1">
        <h3 className="font-semibold text-base text-ink">{title}</h3>
        {description && (
          <p className="text-sm text-ink-soft max-w-[260px] mx-auto leading-snug">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}

function BackButton() {
  const router = useRouter();
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() =>
        navigateBack(router.history, () => {
          void navigate({ to: "/home" });
        })
      }
      className={btn("icon", "icon")}
      aria-label="Back"
    >
      <ChevronLeft className="h-5 w-5 text-ink rtl:rotate-180" />
    </button>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  back = false,
  right,
  overlay = false,
}: {
  title: ReactNode;
  subtitle?: string;
  back?: boolean;
  right?: ReactNode;
  /** Translucent bar over a full-bleed map (no opaque chrome / grid). */
  overlay?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between px-4 pt-2 pb-3 ${
        overlay
          ? "bg-gradient-to-b from-background/90 via-background/70 to-transparent backdrop-blur-[2px]"
          : ""
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        {back && <BackButton />}
        <div className="min-w-0">
          {title !== "" && title != null && (
            <h1 className="text-2xl leading-tight truncate">{title}</h1>
          )}
          {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {right}
    </div>
  );
}

export function LiveBadge({ children = "LIVE" }: { children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-urgent">
      <span className="relative inline-flex h-2 w-2">
        <span className="absolute inset-0 rounded-full bg-urgent opacity-50 live-pulse-ring" />
        <span className="relative inline-block h-2 w-2 rounded-full bg-urgent" />
      </span>
      {children}
    </span>
  );
}

export function StatusPill({
  tone = "default",
  children,
}: {
  tone?: "default" | "gold" | "urgent" | "success" | "sky";
  children: ReactNode;
}) {
  const tones: Record<string, string> = {
    default: "bg-muted text-foreground",
    gold: "gold-gradient text-gold-foreground",
    urgent: "bg-urgent/10 text-urgent",
    success: "bg-success/15 text-success",
    sky: "bg-surface-muted text-ink",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
