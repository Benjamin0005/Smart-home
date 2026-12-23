import { useEffect, useState } from "react";
import type { Backend } from "../backend/types";

export interface HaNotification {
  notification_id: string;
  title?: string | null;
  message: string;
  created_at: string;
}

interface NotificationMessage {
  type: "current" | "added" | "removed" | "updated";
  notifications: Record<string, HaNotification>;
}

/** Avisos persistentes de Home Assistant (dispositivos nuevos, errores, actualizaciones…), en vivo. */
export function useNotifications(backend: Backend | null) {
  const [items, setItems] = useState<Record<string, HaNotification>>({});

  useEffect(() => {
    setItems({});
    if (!backend) return;
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    backend
      .subscribeMessage<NotificationMessage>((msg) => {
        setItems((prev) => {
          if (msg.type === "current") return msg.notifications;
          if (msg.type === "removed") {
            const next = { ...prev };
            Object.keys(msg.notifications).forEach((id) => delete next[id]);
            return next;
          }
          return { ...prev, ...msg.notifications };
        });
      }, { type: "persistent_notification/subscribe" })
      .then((unsub) => (cancelled ? unsub() : (unsubscribe = unsub)))
      .catch(() => {
        /* versión de Home Assistant sin este mensaje: sin notificaciones */
      });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [backend]);

  const list = Object.values(items).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return {
    list,
    dismiss: (id: string) => backend?.callService("persistent_notification", "dismiss", { notification_id: id }),
    dismissAll: () => backend?.callService("persistent_notification", "dismiss_all", {}),
  };
}

export type NotificationsApi = ReturnType<typeof useNotifications>;
