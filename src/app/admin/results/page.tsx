import { ResultReviewDashboard } from "@/components/result-review-dashboard";

export const dynamic = "force-dynamic";

export default function AdminResultsPage() {
  return <ResultReviewDashboard roles={["admin", "super_admin"]} title="Admin Results Review" />;
}
