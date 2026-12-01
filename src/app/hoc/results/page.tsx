import { ResultReviewDashboard } from "@/components/result-review-dashboard";

export const dynamic = "force-dynamic";

export default function HocResultsPage() {
  return <ResultReviewDashboard roles={["head_academics", "super_admin"]} title="HOD Results Review" />;
}
