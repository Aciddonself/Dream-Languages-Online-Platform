import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

type CompletedLevel = { code: string; name: string; className: string; completedAt: string | null };
export type CompletionCertificatePdfInput = {
  studentName: string;
  registrationNumber: string;
  department: string;
  levels: CompletedLevel[];
  certificateNumber: string;
  issuedAt: Date;
  completedAt: Date;
  issuedBy: string;
  verifyUrl: string;
  logoJpeg: Uint8Array;
  qrPng: Uint8Array;
};

const navy = rgb(0.055, 0.16, 0.29);
const gold = rgb(0.82, 0.63, 0.22);
const cream = rgb(0.98, 0.97, 0.93);
const muted = rgb(0.30, 0.36, 0.43);
const dateLabel = (date: Date) => new Intl.DateTimeFormat("en-UG", { day: "2-digit", month: "long", year: "numeric", timeZone: "Africa/Kampala" }).format(date);

export async function createCompletionCertificatePdf(input: CompletionCertificatePdfInput) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const italic = await pdf.embedFont(StandardFonts.TimesRomanItalic);
  const logo = await pdf.embedJpg(input.logoJpeg);
  const qr = await pdf.embedPng(input.qrPng);

  // Landscape award certificate in the same navy, warm paper and gold palette
  // used by official DLA receipts and school documents.
  const certificate = pdf.addPage([842, 595]);
  certificate.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: cream });
  certificate.drawRectangle({ x: 19, y: 19, width: 804, height: 557, borderColor: navy, borderWidth: 3 });
  certificate.drawRectangle({ x: 28, y: 28, width: 786, height: 539, borderColor: gold, borderWidth: 1.2 });
  certificate.drawImage(logo, { x: 52, y: 487, width: 58, height: 48 });
  certificate.drawText("DREAM LANGUAGES UGANDA", { x: 125, y: 516, size: 19, font: bold, color: navy });
  certificate.drawText("DREAM LANGUAGES AND ADULT LITERACY UGANDA LIMITED", { x: 125, y: 496, size: 9, font: regular, color: muted });
  certificate.drawText("LEARN. GROW. BELONG.", { x: 125, y: 480, size: 9, font: bold, color: gold });
  certificate.drawText("CERTIFICATE OF COMPLETION", { x: 120, y: 427, size: 30, font: bold, color: navy });
  certificate.drawText("This is to certify that", { x: 120, y: 391, size: 15, font: italic, color: muted });
  certificate.drawText(input.studentName.slice(0, 58), { x: 120, y: 350, size: 27, font: bold, color: navy });
  certificate.drawLine({ start: { x: 120, y: 339 }, end: { x: 720, y: 339 }, thickness: 1.5, color: gold });
  certificate.drawText(`Registration number: ${input.registrationNumber}`, { x: 120, y: 315, size: 12, font: regular, color: muted });
  certificate.drawText(`has successfully completed the ${input.department} language programme`, { x: 120, y: 283, size: 15, font: regular, color: navy });
  certificate.drawText("Completed course levels:", { x: 120, y: 258, size: 12, font: regular, color: muted });
  input.levels.forEach((level, index) => {
    certificate.drawText(`${level.code} — ${level.name}`.slice(0, 70), { x: 120, y: 238 - index * 14, size: 10.5, font: bold, color: navy });
  });
  certificate.drawText(`Course completion confirmed ${dateLabel(input.completedAt)}. School fees cleared in full.`, { x: 120, y: 133, size: 10, font: regular, color: muted });
  certificate.drawText(`Awarded ${dateLabel(input.issuedAt)}`, { x: 120, y: 115, size: 10, font: regular, color: muted });
  certificate.drawLine({ start: { x: 120, y: 107 }, end: { x: 340, y: 107 }, thickness: 1, color: navy });
  certificate.drawText(input.issuedBy.slice(0, 40), { x: 120, y: 88, size: 11, font: bold, color: navy });
  certificate.drawText("Authorised DLA Administrator", { x: 120, y: 71, size: 9, font: regular, color: muted });
  certificate.drawImage(qr, { x: 700, y: 63, width: 82, height: 82 });
  certificate.drawText("SCAN TO VERIFY", { x: 704, y: 51, size: 7, font: bold, color: navy });
  certificate.drawText(`Certificate no. ${input.certificateNumber}`, { x: 120, y: 45, size: 8.5, font: regular, color: muted });
  certificate.drawText("dreamlanguagesug.online", { x: 650, y: 32, size: 8, font: regular, color: navy });

  // Formal confirmation letter included as page two of the same download.
  const letter = pdf.addPage([595.28, 841.89]);
  letter.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: cream });
  letter.drawRectangle({ x: 20, y: 20, width: 555.28, height: 801.89, borderColor: navy, borderWidth: 2 });
  letter.drawRectangle({ x: 28, y: 28, width: 539.28, height: 785.89, borderColor: gold, borderWidth: 0.8 });
  letter.drawImage(logo, { x: 48, y: 739, width: 55, height: 45 });
  letter.drawText("DREAM LANGUAGES UGANDA", { x: 116, y: 773, size: 17, font: bold, color: navy });
  letter.drawText("LEARN. GROW. BELONG.  ·  Kampala, Uganda", { x: 117, y: 752, size: 9, font: regular, color: muted });
  letter.drawLine({ start: { x: 48, y: 726 }, end: { x: 547, y: 726 }, thickness: 1.2, color: gold });
  letter.drawText("COURSE COMPLETION & ZERO-BALANCE CONFIRMATION", { x: 48, y: 691, size: 15, font: bold, color: navy });
  letter.drawText(dateLabel(input.issuedAt), { x: 48, y: 658, size: 11, font: regular, color: muted });
  letter.drawText("TO WHOM IT MAY CONCERN", { x: 48, y: 614, size: 12, font: bold, color: navy });
  const paragraphs = [
    `Dream Languages And Adult Literacy Uganda Limited confirms that ${input.studentName}, registration number ${input.registrationNumber}, successfully completed the ${input.department} language programme at DLA.`,
    "The levels below were confirmed from the student's completed enrolments and published final examination records held by the school.",
    `DLA also confirms that the student's recorded school-fee balance was UGX 0 at the time this document was approved. This clearance reflects the school's finance records as of ${dateLabel(input.issuedAt)}.`,
    "This certificate and confirmation letter are official school records. Their authenticity can be checked by scanning the QR code or entering the certificate number on the DLA verification page.",
  ];
  let y = 578;
  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/); let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (regular.widthOfTextAtSize(candidate, 11) > 495 && line) {
        letter.drawText(line, { x: 48, y, size: 11, font: regular, color: navy }); y -= 18; line = word;
      } else line = candidate;
    }
    if (line) { letter.drawText(line, { x: 48, y, size: 11, font: regular, color: navy }); y -= 18; }
    y -= 12;
  }
  letter.drawText("COMPLETED COURSE LEVELS", { x: 48, y: y - 4, size: 11, font: bold, color: navy });
  y -= 27;
  letter.drawRectangle({ x: 48, y: y - 4, width: 499, height: 22, color: navy });
  letter.drawText("LANGUAGE LEVEL", { x: 58, y: y + 3, size: 8, font: bold, color: rgb(1, 1, 1) });
  letter.drawText("CLASS", { x: 272, y: y + 3, size: 8, font: bold, color: rgb(1, 1, 1) });
  letter.drawText("COMPLETED", { x: 432, y: y + 3, size: 8, font: bold, color: rgb(1, 1, 1) });
  y -= 25;
  for (const level of input.levels) {
    letter.drawText(`${level.code} — ${level.name}`.slice(0, 40), { x: 58, y, size: 8.5, font: regular, color: navy });
    letter.drawText(level.className.slice(0, 28), { x: 272, y, size: 8, font: regular, color: navy });
    letter.drawText(level.completedAt ? dateLabel(new Date(level.completedAt)) : dateLabel(input.completedAt), { x: 432, y, size: 7.5, font: regular, color: navy });
    y -= 17;
  }
  y -= 8;
  letter.drawLine({ start: { x: 48, y }, end: { x: 547, y }, thickness: 0.5, color: gold });
  letter.drawText("Fee clearance", { x: 58, y: y - 20, size: 10, font: bold, color: navy });
  letter.drawText("UGX 0 outstanding at approval", { x: 218, y: y - 20, size: 10, font: bold, color: navy });
  letter.drawText(`Cleared ${dateLabel(input.issuedAt)}`, { x: 400, y: y - 20, size: 9, font: regular, color: muted });
  letter.drawLine({ start: { x: 48, y: 100 }, end: { x: 260, y: 100 }, thickness: 1, color: navy });
  letter.drawText(input.issuedBy.slice(0, 42), { x: 48, y: 82, size: 10, font: bold, color: navy });
  letter.drawText("Authorised DLA Administrator", { x: 48, y: 66, size: 9, font: regular, color: muted });
  letter.drawImage(qr, { x: 462, y: 69, width: 68, height: 68 });
  letter.drawText(`Certificate no. ${input.certificateNumber}`, { x: 48, y: 43, size: 8, font: regular, color: muted });
  letter.drawText(input.verifyUrl.slice(0, 76), { x: 48, y: 31, size: 7, font: regular, color: muted });
  return new Uint8Array(await pdf.save());
}
