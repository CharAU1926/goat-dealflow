import { DismissibleNotifications } from "@/components/notifications-banner-list";
import type { NotificationItem } from "@/lib/notifications";
import { createClient } from "@/lib/supabase/server";

/**
 * Celebratory banner for unread approval notifications written by operators.
 * Renders nothing for signed-out users, when nothing is unread, or if the table is unavailable.
 */
export async function NotificationsBanner() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("founder_notifications")
    .select("id, message")
    .eq("user_id", user.id)
    .is("read_at", null)
    // Investor-contact rows share this table and carry no message.
    .not("message", "is", null)
    .order("created_at", { ascending: false })
    .limit(5)
    .overrideTypes<NotificationItem[]>();
  if (error) {
    console.error("Notifications query error:", error);
    return null;
  }
  if (!data || data.length === 0) return null;
  return <DismissibleNotifications items={data} />;
}
