import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { studentRulesSections } from "@/lib/student-rules";

const W = 595.28;
const H = 841.89;
const navy = rgb(0.055, 0.16, 0.29);
const gold = rgb(0.82, 0.63, 0.22);
const ink = rgb(0.16, 0.2, 0.27);
const muted = rgb(0.38, 0.43, 0.5);

export async function createStudentRulesPdf(logoJpeg: Uint8Array) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await pdf.embedJpg(logoJpeg);
  let pageNo = 0;
  let page!: PDFPage;
  let y = 0;

  const addPage = () => {
    page = pdf.addPage([W, H]);
    pageNo += 1;
    page.drawRectangle({ x: 0, y: H - 92, width: W, height: 92, color: navy });
    page.drawRectangle({ x: 0, y: H - 97, width: W, height: 5, color: gold });
    page.drawImage(logo, { x: 38, y: H - 79, width: 52, height: 52 });
    page.drawText("DREAM LANGUAGES UGANDA", { x: 104, y: H - 51, size: 15, font: bold, color: rgb(1, 1, 1) });
    page.drawText("STUDENT RULES AND REGULATIONS", { x: 105, y: H - 72, size: 9, font: regular, color: rgb(0.94, 0.82, 0.52) });
    page.drawLine({ start: { x: 38, y: 42 }, end: { x: W - 38, y: 42 }, thickness: 0.8, color: gold });
    page.drawText("Dream Languages And Adult Literacy Uganda Limited · Kampala, Uganda", { x: 38, y: 27, size: 7, font: regular, color: muted });
    page.drawText(`PAGE ${pageNo}`, { x: W - 76, y: 27, size: 7, font: bold, color: navy });
    y = H - 128;
    return page;
  };

  const ensureSpace = (height: number) => { if (y - height < 65) addPage(); };
  const wrap = (value: string, font: PDFFont, size: number, maxWidth: number) => {
    const words = value.split(/\s+/);
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > maxWidth && current) { lines.push(current); current = word; }
      else current = next;
    }
    if (current) lines.push(current);
    return lines;
  };

  addPage();
  page.drawText("STUDENT HANDBOOK", { x: 38, y, size: 20, font: bold, color: navy });
  y -= 23;
  page.drawText("School rules, learning expectations and student acknowledgement", { x: 38, y, size: 9, font: regular, color: muted });
  y -= 24;
  const intro = "This handbook applies to students enrolled in DLA programmes and to their use of DLA learning spaces, classes, materials and student services. Please read it with a parent or guardian where appropriate, and ask DLA staff if any rule needs clarification.";
  for (const line of wrap(intro, regular, 9, W - 76)) {
    ensureSpace(14);
    page.drawText(line, { x: 38, y, size: 9, font: regular, color: ink });
    y -= 13;
  }
  y -= 9;

  for (const section of studentRulesSections) {
    ensureSpace(34);
    page.drawText(section.title, { x: 38, y, size: 11, font: bold, color: navy });
    y -= 18;
    for (const paragraph of section.paragraphs) {
      const lines = wrap(paragraph, regular, 8.8, W - 76);
      ensureSpace(lines.length * 13 + 10);
      for (const line of lines) {
        page.drawText(line, { x: 42, y, size: 8.8, font: regular, color: ink });
        y -= 13;
      }
      y -= 7;
    }
    if (section.title === "Student acknowledgement") {
      ensureSpace(45);
      page.drawText("Student name: ___________________________________   Registration no.: __________________________", { x: 38, y, size: 8.5, font: regular, color: ink });
      y -= 20;
      page.drawText("Student signature: _______________________________   Date: ____________________________________", { x: 38, y, size: 8.5, font: regular, color: ink });
      y -= 20;
      page.drawText("Parent / guardian (if under 18): _____________________   Signature: ______________________________", { x: 38, y, size: 8.5, font: regular, color: ink });
    }
  }
  return new Uint8Array(await pdf.save());
}
