export const NOTIFICATION_KINDS = ["profile_approved", "startup_approved", "investor_verified"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

const BY = "has been approved by the Khora Flow operator team.";

export const NOTIFICATION_MESSAGES: Record<NotificationKind, string> = {
  profile_approved: `🎉 Congratulations! Your profile ${BY}`,
  startup_approved: `🎉 Congratulations! Your startup ${BY}`,
  investor_verified: `🎉 Congratulations! Your investor verification ${BY} The full data room is now unlocked.`,
};

export type NotificationItem = { id: string; message: string };
