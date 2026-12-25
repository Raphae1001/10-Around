import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { NotificationsPrimerDialog } from "@/components/onboarding/NotificationsPrimerDialog";
import { openAppSettings } from "@/lib/native";
import { getPushPermission, requestPushPermission } from "@/lib/push-permission";

/**
 * Gate for any "notify me" opt-in: resolves true only once notifications are
 * allowed. Not yet asked → in-app primer, then the OS prompt. Refused → toast
 * with a shortcut to the app's iOS Settings. Render `primer` once in the screen.
 */
export function useNotifyPermission(userId: string | undefined) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const resolver = useRef<((allow: boolean) => void) | null>(null);

  const showDenied = useCallback(() => {
    toast.error(t("notifyPermission.deniedTitle"), {
      description: t("notifyPermission.deniedBody"),
      action: { label: t("notifyPermission.openSettings"), onClick: () => void openAppSettings() },
    });
  }, [t]);

  const ensurePermission = useCallback(async (): Promise<boolean> => {
    let state: Awaited<ReturnType<typeof getPushPermission>>;
    try {
      state = await getPushPermission();
    } catch {
      state = "prompt";
    }
    if (state === "granted") return true;
    if (state === "denied") {
      showDenied();
      return false;
    }
    const allow = await new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setOpen(true);
    });
    if (!allow) return false;
    const granted = await requestPushPermission(userId).catch(() => false);
    if (!granted) showDenied();
    return granted;
  }, [userId, showDenied]);

  const close = useCallback((allow: boolean) => {
    setOpen(false);
    resolver.current?.(allow);
    resolver.current = null;
  }, []);

  const primer = (
    <NotificationsPrimerDialog
      open={open}
      onAllow={() => close(true)}
      onCancel={() => close(false)}
    />
  );

  return { ensurePermission, primer };
}
