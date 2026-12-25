import { useTranslation } from "react-i18next";
import { Bell } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Props = {
  open: boolean;
  /** The system permission request always follows this button. */
  onAllow: () => void;
  /** Optional "Not now" (in-app opt-ins); onboarding has no way out but Continue. */
  onCancel?: () => void;
};

export function NotificationsPrimerDialog({ open, onAllow, onCancel }: Props) {
  const { t } = useTranslation();

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && onCancel) onCancel();
      }}
    >
      <AlertDialogContent className="max-w-[340px] max-h-[85vh] overflow-y-auto">
        <AlertDialogHeader>
          <div className="mx-auto mb-2 h-12 w-12 rounded-2xl bg-gold-soft dark:bg-gold/20 flex items-center justify-center text-gold">
            <Bell className="h-6 w-6" />
          </div>
          <AlertDialogTitle className="text-center">
            {t("auth.notificationsPrimer.title")}
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-center text-sm text-muted-foreground">
              <p>{t("auth.notificationsPrimer.body")}</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {onCancel && (
            // Closing (Later / Escape) goes through onOpenChange above.
            <AlertDialogCancel>{t("common.later")}</AlertDialogCancel>
          )}
          <AlertDialogAction onClick={onAllow}>
            {t("auth.notificationsPrimer.allow")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
