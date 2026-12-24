/**
 * Profile "Invite friends" card: opens the native share sheet with a ready
 * message and the app link. No intermediate screen.
 */
import { useTranslation } from "react-i18next";
import { ChevronRight, UserPlus } from "lucide-react";
import { shareAppInvite } from "@/lib/share";
import { tapLight } from "@/lib/haptics";

export function InviteFriendsCard({ className = "" }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={() => {
        void tapLight();
        shareAppInvite(t);
      }}
      className={`w-full min-h-[72px] rounded-lg border border-accent/20 bg-accent/[0.07] px-4 py-3.5 flex items-center gap-3.5 text-start active:scale-[0.99] transition-transform ${className}`}
    >
      <span className="h-11 w-11 rounded-full bg-accent text-accent-foreground flex items-center justify-center shrink-0">
        <UserPlus className="h-5 w-5" strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-ink leading-snug">
          {t("profile.invite.title")}
        </span>
        <span className="block text-[13px] text-ink-soft mt-0.5 leading-snug">
          {t("profile.invite.subtitle")}
        </span>
      </span>
      <ChevronRight className="h-5 w-5 text-accent shrink-0 rtl:rotate-180" />
    </button>
  );
}
