import { redirect } from "next/navigation";
import { requireRole } from "@/lib/rbac";

export default async function TeacherStudentDocumentsPage() {
  await requireRole(["teacher"]);
  redirect("/teacher/report-cards");
}
