"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const idsSchema = z.array(z.uuid()).min(1).max(20);

/** Marks the caller's own notifications as read. Row-level security restricts this to their own rows. */
export async function dismissNotifications(ids: unknown): Promise<{ success: boolean }> {
  const parsed = idsSchema.safeParse(ids);
  if (!parsed.success) return { success: false };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false };

  const { error } = await supabase.from("founder_notifications").update({ read_at: new Date().toISOString() }).in("id", parsed.data).eq("user_id", user.id).is("read_at", null);
  if (error) console.error("Dismiss notifications error:", error);
  return { success: !error };
}
