import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

const W = 595.28;
const H = 841.89;
const navy = rgb(0.055, 0.16, 0.29);
const gold = rgb(0.82, 0.63, 0.22);
const ink = rgb(0.16, 0.2, 0.27);
const muted = rgb(0.38, 0.43, 0.5);
const pale = rgb(0.96, 0.95, 0.91);

type FormInput = { name?: string; registrationNumber?: string; email?: string; phone?: string; gender?: string; birthDate?: string; age?: string; nationality?: string; residence?: string; department?: string; level?: string; studyMode?: string; logoJpeg: Uint8Array };

function text(page: PDFPage, value: string, x: number, y: number, size: number, font: PDFFont, color = ink) {
  page.drawText(value, { x, y, size, font, color, maxWidth: W - x - 38 });
}

function header(page: PDFPage, logo: Awaited<ReturnType<PDFDocument["embedJpg"]>>, fonts: { regular: PDFFont; bold: PDFFont }, pageNo: number) {
  page.drawRectangle({ x: 0, y: H - 105, width: W, height: 105, color: navy });
  page.drawRectangle({ x: 0, y: H - 110, width: W, height: 5, color: gold });
  page.drawImage(logo, { x: 38, y: H - 86, width: 58, height: 58 });
  text(page, "DREAM LANGUAGES UGANDA", 111, H - 57, 16, fonts.bold, rgb(1, 1, 1));
  text(page, "Lifelong Training For All Ages", 112, H - 77, 10, fonts.regular, rgb(0.94, 0.82, 0.52));
  text(page, "STUDENT REGISTRATION FORM · 2027", 38, H - 139, 15, fonts.bold, navy);
  page.drawLine({ start: { x: 38, y: H - 148 }, end: { x: W - 38, y: H - 148 }, thickness: 1, color: gold });
  page.drawLine({ start: { x: 38, y: 39 }, end: { x: W - 38, y: 39 }, thickness: 0.8, color: gold });
  text(page, "P.O. Box 123526, Kampala-GPO · +256 775 566 832 / +256 742 259 976", 38, 25, 7, fonts.regular, muted);
  text(page, "info@dreamlanguagesug.com · dreamlanguagesug.online", 38, 13, 7, fonts.regular, muted);
  text(page, `PAGE ${pageNo} OF 5`, W - 105, 25, 7, fonts.bold, navy);
}

function section(page: PDFPage, label: string, title: string, y: number, bold: PDFFont) {
  page.drawRectangle({ x: 38, y: y - 8, width: W - 76, height: 23, color: pale });
  text(page, `${label}  ${title}`, 45, y, 10, bold, navy);
  return y - 27;
}

function field(page: PDFPage, label: string, value: string | undefined, x: number, y: number, width: number, fonts: { regular: PDFFont; bold: PDFFont }, height = 27) {
  text(page, label, x, y, 7.3, fonts.bold, muted);
  page.drawLine({ start: { x, y: y - height + 7 }, end: { x: x + width, y: y - height + 7 }, thickness: 0.65, color: rgb(0.65, 0.68, 0.71) });
  if (value) text(page, value.slice(0, 70), x + 2, y - 12, 9, fonts.regular, ink);
}

function checks(page: PDFPage, label: string, options: string[], x: number, y: number, fonts: { regular: PDFFont; bold: PDFFont }, columns = 3) {
  text(page, label, x, y, 7.3, fonts.bold, muted);
  const colWidth = (W - x - 38) / columns;
  let cursorY = y - 16;
  options.forEach((option, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const xx = x + col * colWidth;
    const yy = cursorY - row * 17;
    page.drawRectangle({ x: xx, y: yy - 2, width: 8, height: 8, borderColor: muted, borderWidth: 0.7 });
    text(page, option, xx + 12, yy - 1, 7.6, fonts.regular, ink);
  });
  return cursorY - Math.ceil(options.length / columns) * 17 - 5;
}

export async function createStudentRegistrationFormPdf(input: FormInput) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await pdf.embedJpg(input.logoJpeg);
  const fonts = { regular, bold };
  const pages = [pdf.addPage([W, H]), pdf.addPage([W, H]), pdf.addPage([W, H]), pdf.addPage([W, H]), pdf.addPage([W, H])];
  pages.forEach((page, i) => header(page, logo, fonts, i + 1));

  let y = 675;
  y = section(pages[0], "A", "STUDENT PERSONAL DETAILS", y, bold);
  field(pages[0], "Academic year", "2027", 42, y, 120, fonts);
  field(pages[0], "Registration number", input.registrationNumber, 180, y, 230, fonts);
  field(pages[0], "Date", undefined, 430, y, 120, fonts);
  y -= 40;
  field(pages[0], "Full name (as shown on ID)", input.name, 42, y, 335, fonts);
  pages[0].drawRectangle({ x: 425, y: y - 30, width: 105, height: 128, borderColor: muted, borderWidth: 0.8 });
  text(pages[0], "PASSPORT PHOTO", 442, y + 4, 7, bold, muted);
  text(pages[0], "35 × 45 mm", 456, y - 8, 7, regular, muted);
  y -= 39;
  field(pages[0], "Student number / ID", input.registrationNumber, 42, y, 225, fonts);
  field(pages[0], "Date of birth", input.birthDate, 285, y, 125, fonts);
  y -= 39;
  checks(pages[0], "Gender", ["Male", "Female", "Prefer not to say"], 42, y, fonts, 3);
  y -= 45;
  field(pages[0], "Nationality", input.nationality, 42, y, 150, fonts);
  field(pages[0], "Age", input.age, 208, y, 55, fonts);
  field(pages[0], "Telephone", input.phone, 280, y, 130, fonts);
  field(pages[0], "Alternative telephone", undefined, 425, y, 125, fonts);
  y -= 39;
  field(pages[0], "Email", input.email, 42, y, 245, fonts);
  field(pages[0], "Residential address", input.residence, 305, y, 245, fonts);
  y -= 50;
  y = section(pages[0], "B", "COURSE REGISTRATION", y, bold);
  y = checks(pages[0], "Language courses (select all that apply)", ["German", "English", "Basic English", "French", "Spanish", "Dutch", "Arabic", "Chinese (Mandarin)", "Kiswahili", "Luganda", "IELTS Preparation"], 42, y, fonts, 3);
  y = checks(pages[0], "Business courses", ["English for Business", "Kiswahili for Business", "Public Speaking"], 42, y, fonts, 2);
  y = checks(pages[0], "IT courses", ["Basic Computer", "Computer Knowledge"], 42, y, fonts, 2);
  field(pages[0], "Other course", undefined, 42, y, 508, fonts);
  y -= 38;
  checks(pages[0], "Course level", ["A1", "A2", "B1", "B2", "C1", "Other"], 42, y, fonts, 3);

  y = 675;
  y = section(pages[1], "B", "COURSE REGISTRATION · CONTINUED", y, bold);
  checks(pages[1], "Course duration", ["1 month", "2 months", "3 months", "3½ months", "6 months", "Other"], 42, y, fonts, 3);
  y -= 55;
  checks(pages[1], "Class type", ["Group", "Private", "Online", "Weekend", "Evening"], 42, y, fonts, 3);
  y -= 48;
  field(pages[1], "Preferred schedule / registered study mode", input.studyMode, 42, y, 508, fonts);
  y -= 39;
  field(pages[1], "Registered language / course", input.department, 42, y, 245, fonts);
  field(pages[1], "Assigned level / class", input.level, 305, y, 245, fonts);
  y -= 39;
  field(pages[1], "Course start date (2027)", undefined, 42, y, 155, fonts);
  field(pages[1], "Expected completion", undefined, 215, y, 155, fonts);
  field(pages[1], "Learning centre", undefined, 388, y, 162, fonts);
  y -= 45;
  checks(pages[1], "Purpose of study", ["Language training", "Study abroad", "Visa guidance", "Career / Ausbildung", "Other"], 42, y, fonts, 3);
  // Emergency contact details are grouped on page 3.

  y = 675;
  y = section(pages[2], "C", "NEXT OF KIN / EMERGENCY CONTACT", y, bold);
  field(pages[2], "Full name", undefined, 42, y, 245, fonts);
  field(pages[2], "Relationship", undefined, 305, y, 245, fonts);
  y -= 38;
  field(pages[2], "Gender", undefined, 42, y, 150, fonts);
  field(pages[2], "Nationality", undefined, 208, y, 160, fonts);
  field(pages[2], "ID / Passport number", undefined, 384, y, 166, fonts);
  y -= 38;
  field(pages[2], "Occupation", undefined, 42, y, 220, fonts);
  field(pages[2], "Employer", undefined, 278, y, 272, fonts);
  y -= 38;
  field(pages[2], "Telephone", undefined, 42, y, 155, fonts);
  field(pages[2], "Alternative telephone", undefined, 213, y, 155, fonts);
  field(pages[2], "Email", undefined, 384, y, 166, fonts);
  y -= 38;
  field(pages[2], "Residence / address", undefined, 42, y, 245, fonts);
  field(pages[2], "Origin district / village", undefined, 305, y, 245, fonts);
  y -= 43;
  checks(pages[2], "Preferred contact method", ["Phone", "WhatsApp", "SMS", "Email"], 42, y, fonts, 4);
  y -= 42;
  checks(pages[2], "May DLA contact this person in an emergency?", ["Yes", "No"], 42, y, fonts, 2);
  y -= 42;
  field(pages[2], "Second emergency contact — name and relationship", undefined, 42, y, 245, fonts);
  field(pages[2], "Phone and email", undefined, 305, y, 245, fonts);
  y -= 38;
  field(pages[2], "Additional emergency contact authorisation / notes", undefined, 42, y, 508, fonts);
  y = 675;
  y = section(pages[3], "D", "PAYMENT AND OFFICE RECORDS", y, bold);
  field(pages[3], "Course fee (UGX)", undefined, 42, y, 155, fonts);
  field(pages[3], "Registration fee", undefined, 213, y, 155, fonts);
  field(pages[3], "Amount paid", undefined, 384, y, 166, fonts);
  y -= 39;
  field(pages[3], "Outstanding balance", undefined, 42, y, 155, fonts);
  field(pages[3], "Payment method", undefined, 213, y, 155, fonts);
  field(pages[3], "Receipt / reference", undefined, 384, y, 166, fonts);
  y -= 42;
  checks(pages[3], "Payment status", ["Fully paid", "Partial", "Pending"], 42, y, fonts, 3);
  y -= 45;
  field(pages[3], "Assigned teacher / class", undefined, 42, y, 508, fonts);
  y -= 49;
  y = section(pages[3], "E", "STUDENT DECLARATION", y, bold);
  const declaration = "I confirm that the information supplied is accurate. I will attend and participate in my classes, follow DLA student rules, meet my agreed payment dates, and use DLA resources responsibly. I understand that my personal information is handled for registration, learning, finance and student support.";
  text(pages[3], declaration, 42, y, 8.4, regular);
  y -= 40;
  field(pages[3], "Student full name", input.name, 42, y, 245, fonts);
  field(pages[3], "Student signature", undefined, 305, y, 145, fonts);
  field(pages[3], "Date", undefined, 466, y, 84, fonts);
  y -= 41;
  text(pages[3], "For a student under 18: parent / guardian completion and consent", 42, y, 8, bold, navy);
  y -= 15;
  field(pages[3], "Parent / guardian name", undefined, 42, y, 245, fonts);
  field(pages[3], "Signature", undefined, 305, y, 145, fonts);
  field(pages[3], "Date", undefined, 466, y, 84, fonts);
  y -= 56;
  y = 675;
  y = section(pages[4], "F", "OFFICIAL USE", y, bold);
  field(pages[4], "Registration approved by", undefined, 42, y, 245, fonts);
  field(pages[4], "Admission status", undefined, 305, y, 245, fonts);
  y -= 39;
  checks(pages[4], "Office checklist", ["Photo received", "Student record created", "Receipt issued"], 42, y, fonts, 3);
  y -= 43;
  field(pages[4], "Notes", undefined, 42, y, 508, fonts, 47);
  y -= 65;
  field(pages[4], "Staff signature", undefined, 42, y, 245, fonts);
  field(pages[4], "Date", undefined, 305, y, 245, fonts);

  return new Uint8Array(await pdf.save());
}
