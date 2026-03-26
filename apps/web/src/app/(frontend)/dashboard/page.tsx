import { redirect } from "next/navigation";

/**
 * Dashboard redirects to Play Hub (unified in PR #221)
 */
export default function DashboardPage() {
  redirect("/play");
}
