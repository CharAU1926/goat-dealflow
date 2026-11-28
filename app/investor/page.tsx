import { redirect } from "next/navigation";
import { getInvestorProgress } from "@/lib/progress";
import { requireInvestorPage } from "@/lib/investor-session";

// Smart auto-progression: mandate -> verification evidence -> workspace. Pending investors browse the
// preview deck; approval unlocks Tier 2 automatically because that gate lives in the database.
export default async function InvestorPage() {
  const { user } = await requireInvestorPage("/investor");
  const progress = await getInvestorProgress(user.id);
  redirect(progress.resumePath);
}
