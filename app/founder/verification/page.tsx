import { redirect } from "next/navigation";

// There is one startup form. This older address is kept so existing links and bookmarks still work.
export default function FounderVerificationPage() {
  redirect("/founder/startup");
}
