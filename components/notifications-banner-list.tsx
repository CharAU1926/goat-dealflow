"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { dismissNotifications } from "@/app/actions/notifications";
import type { NotificationItem } from "@/lib/notifications";

export function DismissibleNotifications({ items }: { items: NotificationItem[] }) {
  const [visible, setVisible] = useState(items);

  function dismiss(id: string) {
    setVisible((current) => current.filter((item) => item.id !== id));
    dismissNotifications([id]).catch((error) => console.error("Dismiss notification failed", error));
  }

  if (visible.length === 0) return null;
  return (
    <div className="mb-5 space-y-3" role="status">
      {visible.map((item) => (
        <div key={item.id} className="flex items-start justify-between gap-4 rounded-2xl border border-emerald-400/40 bg-emerald-400/10 p-4 text-sm font-medium leading-6 text-emerald-100">
          <p>{item.message}</p>
          <button type="button" onClick={() => dismiss(item.id)} aria-label="Dismiss notification" className="shrink-0 rounded-md p-1 text-emerald-200/70 transition-colors hover:text-white">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
