import { redirect } from "next/navigation";

export default async function TeacherStudentDocumentsPage() {
  redirect("/teacher/exams#report-cards");
}
