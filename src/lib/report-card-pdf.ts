import sharp from "sharp";
import { createDlaDigitalStampSvg } from "@/lib/pdf";
import { DLA_STAMP_FONT } from "@/lib/dla-stamp-font";
import { getLanguageAssessment } from "@/lib/language-assessments";

export type ReportCardAssessment = {
  title: string;
  score: number | null;
  grade: string | null;
  listening?: number | null;
  speaking?: number | null;
  writing?: number | null;
  reading?: number | null;
  translation?: number | null;
  grammar?: number | null;
  departmentCode?: string | null;
};

export type ReportCardStamp = {
  stamperName: string;
  stamperTitle: string;
  date: string;
  logoJpeg: Uint8Array;
};

export type ReportCardData = {
  studentName: string;
  registrationNumber: string;
  language: string;
  departmentCode?: string | null;
  level: string;
  reportingPeriod: string;
  date: string;
  assessments: ReportCardAssessment[];
  attendance: { total: number; attended: number; missed: number; rate: number };
  strengths?: string;
  areasForImprovement?: string;
  recommendation?: string;
  finalGrade: string;
  status: string;
  logoJpeg: Uint8Array;
  watermarkPng: Uint8Array;
  stamp: ReportCardStamp;
};

export const REPORT_CARD_TEMPLATE_VERSION = "2026-12-15";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const RASTER_WIDTH = 1785;
const RASTER_HEIGHT = 2526;
const NAVY = "#102b4c";
const GOLD = "#d4ad26";
const PALE_BLUE = "#e4eefb";
const BODY = "#172438";
const MUTED = "#526176";

function normalizedText(value: string) {
  return value
    .replace(/[Ä]/g, "Ae").replace(/[Ö]/g, "Oe").replace(/[Ü]/g, "Ue")
    .replace(/[ä]/g, "ae").replace(/[ö]/g, "oe").replace(/[ü]/g, "ue").replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...");
}

function glyphAdvance(char: string) {
  return DLA_STAMP_FONT.glyphs[char as keyof typeof DLA_STAMP_FONT.glyphs]?.advance ?? DLA_STAMP_FONT.glyphs["?"].advance;
}

function vectorTextWidth(value: string, size: number) {
  const normalized = normalizedText(value);
  const scale = size / DLA_STAMP_FONT.capHeight;
  const tracking = Math.min(18, size * 0.45);
  const total = [...normalized].reduce((sum, char) => sum + glyphAdvance(char), 0) + Math.max(0, normalized.length - 1) * tracking;
  return total * scale;
}

function wrapToWidth(value: string, maxWidth: number, size: number, maxLines: number) {
  const words = normalizedText(tidy(value)).split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (current && vectorTextWidth(next, size) > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= maxLines) return lines;
  const visible = lines.slice(0, maxLines);
  let last = `${visible[maxLines - 1]} ${lines.slice(maxLines).join(" ")}`.trim();
  while (last && vectorTextWidth(`${last}...`, size) > maxWidth) last = last.slice(0, -1).trimEnd();
  visible[maxLines - 1] = last ? `${last}...` : "...";
  return visible;
}

function wrapCompleteToWidth(value: string, maxWidth: number, size: number) {
  const lines: string[] = [];
  let current = "";
  for (const rawWord of normalizedText(tidy(value, "")).split(/\s+/).filter(Boolean)) {
    let word = rawWord;
    while (word && vectorTextWidth(word, size) > maxWidth) {
      let splitAt = 1;
      while (splitAt < word.length && vectorTextWidth(word.slice(0, splitAt + 1), size) <= maxWidth) splitAt++;
      const piece = word.slice(0, splitAt);
      if (current) { lines.push(current); current = ""; }
      lines.push(piece);
      word = word.slice(splitAt);
    }
    if (!word) continue;
    const next = current ? `${current} ${word}` : word;
    if (current && vectorTextWidth(next, size) > maxWidth) { lines.push(current); current = word; }
    else current = next;
  }
  if (current) lines.push(current);
  return lines;
}

function fitToWidth(value: string, maxWidth: number, size: number) {
  let fitted = normalizedText(tidy(value));
  if (vectorTextWidth(fitted, size) <= maxWidth) return fitted;
  while (fitted.length && vectorTextWidth(`${fitted}...`, size) > maxWidth) fitted = fitted.slice(0, -1).trimEnd();
  return fitted ? `${fitted}...` : "...";
}

function fitAllComments(data: ReportCardData, width: number, maxHeight: number) {
  const sections = [
    { title: "Strengths", value: data.strengths },
    { title: "Areas for improvement", value: data.areasForImprovement },
    { title: "Recommendation", value: data.recommendation },
  ];
  for (let size = 7.2; size >= 2.2; size -= 0.2) {
    const lineHeight = size * 1.42;
    const wrapped = sections.map(({ title, value }) => ({
      title,
      lines: wrapCompleteToWidth(tidy(value), width, size),
    }));
    const height = wrapped.reduce((sum, section, index) => sum + size + 4 + section.lines.length * lineHeight + (index < wrapped.length - 1 ? 6 : 0), 0);
    if (height <= maxHeight) return { sections: wrapped, size, lineHeight };
  }
  const size = 2.2;
  return { sections: sections.map(({ title, value }) => ({ title, lines: wrapCompleteToWidth(tidy(value), width, size) })), size, lineHeight: size * 1.42 };
}

function tidy(value: string | null | undefined, fallback = "Not recorded") {
  const normalized = value?.replace(/\s+/g, " ").trim();
  return normalized || fallback;
}

function limit(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

function text(
  content: string,
  x: number,
  y: number,
  size: number,
  color = BODY,
  weight = 400,
  anchor: "start" | "middle" | "end" = "start",
) {
  if ([...content].some((char) => (char.codePointAt(0) ?? 0) > 127)) {
    const escaped = content.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const textAnchor = anchor === "middle" ? "middle" : anchor === "end" ? "end" : "start";
    return `<text x="${x}" y="${y}" text-anchor="${textAnchor}" font-family="sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}">${escaped}</text>`;
  }
  const normalized = normalizedText(content);
  const chars = [...normalized];
  const scale = size / DLA_STAMP_FONT.capHeight;
  const tracking = Math.min(18, size * 0.45);
  const advances = chars.map(glyphAdvance);
  const total = advances.reduce((sum, advance) => sum + advance, 0) + Math.max(0, chars.length - 1) * tracking;
  let cursor = anchor === "middle" ? -total / 2 : anchor === "end" ? -total : 0;
  const stroke = weight >= 600 ? ` stroke="${color}" stroke-width="${(DLA_STAMP_FONT.unitsPerEm * 0.035).toFixed(2)}" stroke-linejoin="round"` : "";
  return chars.map((char, index) => {
    const advance = advances[index];
    const glyph = DLA_STAMP_FONT.glyphs[char as keyof typeof DLA_STAMP_FONT.glyphs] ?? DLA_STAMP_FONT.glyphs["?"];
    const result = glyph.path
      ? `<path d="${glyph.path}" fill="${color}"${stroke} transform="translate(${(x + (cursor + advance / 2) * scale).toFixed(3)} ${y.toFixed(3)}) scale(${scale.toFixed(6)} -${scale.toFixed(6)}) translate(${(-advance / 2).toFixed(3)} 0)"/>`
      : "";
    cursor += advance + tracking;
    return result;
  }).join("");
}

function textLines(lines: string[], x: number, y: number, size: number, lineHeight: number, color = BODY, weight = 400) {
  return lines.map((line, index) => text(line, x, y + index * lineHeight, size, color, weight)).join("");
}

function dataUri(jpeg: Uint8Array) {
  return `data:image/jpeg;base64,${Buffer.from(jpeg).toString("base64")}`;
}

function pngDataUri(png: Uint8Array) {
  return `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
}

function digitalStampDataUri(data: ReportCardData) {
  const svg = createDlaDigitalStampSvg(data.stamp.date, data.stamp.logoJpeg);
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

function firstPageSvg(data: ReportCardData, average: number | null, pageNumber?: number) {
  const logo = dataUri(data.logoJpeg);
  const watermark = pngDataUri(data.watermarkPng);
  const departmentCodes = [...new Set(data.assessments.map((assessment) => assessment.departmentCode).filter((code): code is string => Boolean(code)))];
  if (!departmentCodes.length && data.departmentCode) departmentCodes.push(data.departmentCode);
  const resultsRows = departmentCodes.flatMap((code) => {
    const rubric = getLanguageAssessment(code);
    const departmentAssessments = data.assessments.filter((assessment) => !assessment.departmentCode || assessment.departmentCode === code);
    const modules = [...rubric.modules, ...(rubric.advancedModule && departmentAssessments.some((assessment) => assessment.translation !== null && assessment.translation !== undefined) ? [rubric.advancedModule] : [])];
    return modules.map((module) => {
      const marks = departmentAssessments
        .map((assessment) => module.key === "reading" ? assessment.reading ?? assessment.grammar : assessment[module.key])
        .filter((score): score is number => typeof score === "number");
      const score = marks.length ? Math.round(marks.reduce((sum, mark) => sum + mark, 0) / marks.length) : null;
      const grade = score === null ? "Pending" : rubric.gradeBands.find((band) => score * 4 >= band.min)?.label ?? "—";
      return { title: departmentCodes.length > 1 ? `${code} · ${module.label}` : module.label, score, grade };
    }).filter((result) => result.score !== null);
  });
  const skillRowHeight = Math.min(25, 100 / Math.max(resultsRows.length, 1));
  const skillFontSize = Math.max(3.2, Math.min(9.2, skillRowHeight * 0.36));
  const assessmentsSvg = resultsRows.map((result, index) => {
    const rowY = 326 + index * skillRowHeight;
    const fill = index % 2 ? "#f4f7fc" : "#ffffff";
    return [
      `<rect x="51" y="${rowY}" width="493" height="${skillRowHeight}" fill="${fill}" fill-opacity="0.84"/>`,
      `<line x1="51" y1="${rowY + skillRowHeight}" x2="544" y2="${rowY + skillRowHeight}" stroke="${NAVY}" stroke-width="0.7"/>`,
      text(fitToWidth(result.title, 319, skillFontSize), 65, rowY + skillRowHeight * 0.72, skillFontSize),
      text(String(result.score), 423, rowY + skillRowHeight * 0.72, skillFontSize, BODY, 400, "middle"),
      text(fitToWidth(tidy(result.grade, result.score === null ? "Pending" : "—"), 78, skillFontSize), 499, rowY + skillRowHeight * 0.72, skillFontSize, BODY, 400, "middle"),
    ].join("");
  }).join("");
  const overallY = 326 + resultsRows.length * skillRowHeight;
  const overallRow = [
    `<rect x="51" y="${overallY}" width="493" height="25" fill="${PALE_BLUE}" fill-opacity="0.9"/>`,
    `<line x1="51" y1="${overallY + 25}" x2="544" y2="${overallY + 25}" stroke="${NAVY}" stroke-width="0.7"/>`,
    text(data.departmentCode === "GER" ? "Summe" : "Overall Result", 65, overallY + 16, 9.5, NAVY, 700),
    text(average === null ? "Pending" : `${average}%`, 423, overallY + 16, 9.2, NAVY, 700, "middle"),
    text(fitToWidth(tidy(data.finalGrade, "Pending"), 78, 7.6), 499, overallY + 16, 7.6, NAVY, 700, "middle"),
  ].join("");
  const academicBottom = overallY + 25;
  const sectionsY = Math.max(447, academicBottom + 10);
  const finalY = sectionsY + 228;
  const gradingY = finalY + 30;
  const signatureY = gradingY + 43;
  const commentLayout = fitAllComments(data, 465, 150);
  let commentY = sectionsY + 64;
  const commentsSvg = commentLayout.sections.map((section, index) => {
    const parts = [`<rect x="62" y="${commentY - 5}" width="2.2" height="7" rx="1" fill="${GOLD}"/>`, text(section.title, 69, commentY, 6.6, NAVY, 700)];
    commentY += commentLayout.size + 4;
    parts.push(textLines(section.lines, 69, commentY, commentLayout.size, commentLayout.lineHeight, BODY));
    commentY += section.lines.length * commentLayout.lineHeight;
    if (index < commentLayout.sections.length - 1) {
      commentY += 3;
      parts.push(`<line x1="62" y1="${commentY}" x2="533" y2="${commentY}" stroke="#d8e1ed" stroke-width="0.45"/>`);
      commentY += 3;
    }
    return parts.join("");
  }).join("");
  const germanGrades = data.departmentCode === "GER";
  const gradingHeaders = germanGrades ? ["90-100", "80-89", "70-79", "60-69", "50-59", "0-49"] : ["80-100", "70-79", "60-69", "50-59", "0-49"];
  const gradingLabels = germanGrades ? ["Sehr gut", "Gut", "Befriedigend", "Ausreichend", "Mangelhaft", "Ungenügend"] : ["Very Good", "Good", "Satisfactory", "Pass", "Fail"];
  const gradingCells = gradingHeaders.map((value, index) => {
    const cellWidth = 493 / gradingHeaders.length;
    const x = 51 + index * cellWidth;
    const gradeLabel = gradingLabels[index];
    const gradeFontSize = vectorTextWidth(gradeLabel, 5.6) > cellWidth - 8 ? 4.6 : 5.6;
    return [
      `<rect x="${x}" y="${gradingY + 15}" width="${cellWidth}" height="26" fill="${index % 2 ? "#f2f6fb" : "#ffffff"}"/>`,
      text(value, x + cellWidth / 2, gradingY + 26, 6.4, "#ffffff", 700, "middle"),
      text(gradeLabel, x + cellWidth / 2, gradingY + 37, gradeFontSize, BODY, 400, "middle"),
      `<line x1="${x}" y1="${gradingY + 14}" x2="${x}" y2="${gradingY + 41}" stroke="${NAVY}" stroke-width="0.55"/>`,
    ].join("");
  }).join("");
  const signerTitle = tidy(data.stamp.stamperTitle, "Authorised Signatory");
  const signerName = tidy(data.stamp.stamperName, "DLA Authorised Signatory").replace(/\s+Taban\s*$/i, "");
  const stampImage = digitalStampDataUri(data);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="595.28" height="841.89" viewBox="0 0 595.28 841.89">
    <rect width="595.28" height="841.89" fill="#ffffff"/>
    ${!pageNumber ? `<image href="${watermark}" x="130" y="390" width="335" height="317" preserveAspectRatio="xMidYMid meet"/>` : ""}
    <rect width="595.28" height="123" fill="${NAVY}"/>
    <image href="${logo}" x="48" y="19" width="84" height="84" preserveAspectRatio="xMidYMid meet"/>
    <rect x="48" y="19" width="84" height="84" rx="4" fill="none" stroke="${GOLD}" stroke-width="1.6"/>
    ${text("DREAM LANGUAGES UGANDA", 150, 46, 19, "#ffffff", 700)}
    ${text("AND ADULT LITERACY", 150, 64, 10.8, GOLD, 700)}
    ${text("Lifelong Training For All Ages", 150, 82, 9.2, "#dbe6f5", 400)}
    ${text("P.O Box 123526, Kampala-GPO  |  www.dreamlanguagesug.online", 150, 99, 8.1, "#ffffff", 400)}
    ${text("info@dreamlanguagesug.online  |  +256 775 566 832 / +256 742 259 976", 150, 112, 8.1, "#ffffff", 400)}
    <rect y="120" width="595.28" height="5" fill="${GOLD}"/>
    ${text(pageNumber ? "REPORT CARD (CONTINUED)" : "REPORT CARD", PAGE_WIDTH / 2, 159, 22, NAVY, 700, "middle")}
    <line x1="235" y1="168" x2="360" y2="168" stroke="${GOLD}" stroke-width="2"/>
    ${pageNumber ? `<rect x="51" y="182" width="493" height="48" rx="6" fill="${PALE_BLUE}"/><path d="M51 182v48" stroke="${NAVY}" stroke-width="5"/>${text(limit(data.studentName, 55), 70, 202, 10, NAVY, 700)}${text(`Registration No.: ${limit(data.registrationNumber, 27)}`, 70, 218, 8.4, MUTED, 400)}${text(`Page ${pageNumber}`, 525, 218, 8.4, MUTED, 400, "end")}` : `
      <rect x="51" y="182" width="493" height="94" rx="7" fill="${PALE_BLUE}"/>
      <path d="M51 182v94" stroke="${NAVY}" stroke-width="5"/>
      ${text("STUDENT’S NAME", 70, 203, 8.2, MUTED, 700)}
      ${text(fitToWidth(data.studentName, 456, 12), 70, 224, 12, NAVY, 700)}
      <line x1="70" y1="235" x2="526" y2="235" stroke="#8191a8" stroke-width="0.6"/>
      ${text("LANGUAGE", 70, 254, 8, MUTED, 700)}
      ${text("LEVEL", 210, 254, 8, MUTED, 700)}
      ${text("REPORTING PERIOD", 286, 254, 8, MUTED, 700)}
      ${text("DATE", 422, 254, 8, MUTED, 700)}
      ${text(fitToWidth(data.language, 123, 8.2), 70, 268, 8.2, BODY, 600)}
      ${text(fitToWidth(data.level, 62, 8.2), 210, 268, 8.2, BODY, 600)}
      ${text(fitToWidth(data.reportingPeriod, 120, 8.2), 286, 268, 8.2, BODY, 600)}
      ${text(fitToWidth(data.date, 100, 8.2), 422, 268, 8.2, BODY, 600)}
      <line x1="70" y1="271" x2="197" y2="271" stroke="#8191a8" stroke-width="0.5"/>
      <line x1="210" y1="271" x2="276" y2="271" stroke="#8191a8" stroke-width="0.5"/>
      <line x1="286" y1="271" x2="410" y2="271" stroke="#8191a8" stroke-width="0.5"/>
      <line x1="422" y1="271" x2="526" y2="271" stroke="#8191a8" stroke-width="0.5"/>
    `}
    ${text("ACADEMIC RESULTS", 51, 298, 11.2, NAVY, 700)}
    <rect x="51" y="304" width="493" height="22" rx="6" fill="${NAVY}"/>
    <path d="M51 319v7h493v-7" fill="${NAVY}"/>
    ${text(data.departmentCode === "GER" ? "Modul" : "Module", 173, 319, 9, "#ffffff", 700, "middle")}
    ${text(data.departmentCode === "GER" ? "Punkte" : "Score", 423, 319, 9, "#ffffff", 700, "middle")}
    ${text(data.departmentCode === "GER" ? "Note" : "Grade", 499, 319, 9, "#ffffff", 700, "middle")}
    ${assessmentsSvg}
    ${overallRow}
    <rect x="51" y="326" width="493" height="${academicBottom - 326}" rx="5" fill="none" stroke="${NAVY}" stroke-width="0.9"/>
    <line x1="389" y1="304" x2="389" y2="${academicBottom}" stroke="${NAVY}" stroke-width="0.55"/>
    <line x1="454" y1="304" x2="454" y2="${academicBottom}" stroke="${NAVY}" stroke-width="0.55"/>
    <rect x="51" y="${sectionsY}" width="493" height="30" rx="7" fill="${PALE_BLUE}" stroke="${NAVY}" stroke-width="0.8"/>
    ${text("ATTENDANCE", 62, sectionsY + 12, 6.6, NAVY, 700)}
    ${text(`Total classes: ${data.attendance.total}     Attended: ${data.attendance.attended}     Missed: ${data.attendance.missed}     Rate: ${data.attendance.rate}%`, 62, sectionsY + 23, 7.2, BODY, 600)}
    <rect x="51" y="${sectionsY + 34}" width="493" height="${finalY - sectionsY - 42}" rx="7" fill="#ffffff" fill-opacity="0.84" stroke="${NAVY}" stroke-width="0.9"/>
    <path d="M58 ${sectionsY + 34}h479a7 7 0 0 1 7 7v13h-493v-13a7 7 0 0 1 7-7z" fill="${NAVY}"/>
    ${text("TEACHER COMMENTS", 62, sectionsY + 47, 7.6, "#ffffff", 700)}
    ${commentsSvg}
    <rect x="51" y="${finalY}" width="493" height="25" rx="7" fill="${PALE_BLUE}"/>
    ${text("Final Grade:", 115, finalY + 16, 8.4, NAVY, 700, "middle")}
    <rect x="181" y="${finalY + 3}" width="93" height="19" rx="5" fill="#ffffff" stroke="${NAVY}" stroke-width="0.8"/>
    ${text(fitToWidth(tidy(data.finalGrade, "Pending"), 83, 7), 227.5, finalY + 16, 7, NAVY, 700, "middle")}
    ${text("Status:", 332, finalY + 16, 8.4, NAVY, 700, "middle")}
    <rect x="361" y="${finalY + 3}" width="110" height="19" rx="5" fill="#ffffff" stroke="${NAVY}" stroke-width="0.8"/>
    ${text(fitToWidth(tidy(data.status, "Pending"), 99, 6.5), 416, finalY + 16, 6.5, NAVY, 700, "middle")}
    ${text("GRADING KEY", 51, gradingY + 10, 7, NAVY, 700)}
    <rect x="51" y="${gradingY + 14}" width="493" height="27" rx="4" fill="${NAVY}"/>
    ${gradingCells}
    <rect x="51" y="${signatureY}" width="493" height="${Math.max(62, Math.min(82, 833 - signatureY))}" rx="7" fill="#ffffff" stroke="${NAVY}" stroke-width="0.9"/>
    <path d="M58 ${signatureY}h479a7 7 0 0 1 7 7v12h-493v-12a7 7 0 0 1 7-7z" fill="${NAVY}"/>
    ${text("Official Approval", 66, signatureY + 13, 7.6, "#ffffff", 700)}
    <image href="${stampImage}" x="65" y="${signatureY + 17}" width="55" height="55" preserveAspectRatio="xMidYMid meet"/>
    ${text(fitToWidth(signerName, 300, 8), 340, signatureY + 43, 8, NAVY, 700, "middle")}
    ${text(fitToWidth(signerTitle, 300, 7), 340, signatureY + 58, 7, MUTED, 600, "middle")}
    <rect y="836" width="595.28" height="5.89" fill="${NAVY}"/>
    <rect y="833" width="595.28" height="2.5" fill="${GOLD}"/>
  </svg>`;
}

async function renderSvg(svg: string) {
  return new Uint8Array(await sharp(Buffer.from(svg))
    .resize(RASTER_WIDTH, RASTER_HEIGHT, { fit: "fill" })
    .jpeg({ quality: 94, chromaSubsampling: "4:4:4" })
    .toBuffer());
}

function createImagePdf(pages: Uint8Array[]) {
  if (!pages.length) throw new Error("A report card must contain at least one page.");
  const objects: (string | Buffer)[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${3 + index * 3} 0 R`).join(" ")}] /Count ${pages.length} >>`,
  ];
  pages.forEach((jpeg, index) => {
    const pageId = 3 + index * 3;
    const imageId = pageId + 1;
    const contentId = pageId + 2;
    const info = jpegDimensions(jpeg);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /XObject << /PageImage ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    const header = Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.byteLength} >>\nstream\n`, "ascii");
    objects.push(Buffer.concat([header, Buffer.from(jpeg), Buffer.from("\nendstream", "ascii")]));
    const content = `q\n${PAGE_WIDTH} 0 0 ${PAGE_HEIGHT} 0 0 cm\n/PageImage Do\nQ`;
    objects.push(`<< /Length ${Buffer.byteLength(content, "ascii")} >>\nstream\n${content}\nendstream`);
  });

  const chunks: Buffer[] = [Buffer.from("%PDF-1.4\n", "ascii")];
  const offsets = [0];
  let offset = chunks[0].length;
  objects.forEach((body, index) => {
    offsets.push(offset);
    const chunk = Buffer.isBuffer(body)
      ? Buffer.concat([Buffer.from(`${index + 1} 0 obj\n`, "ascii"), body, Buffer.from("\nendobj\n", "ascii")])
      : Buffer.from(`${index + 1} 0 obj\n${body}\nendobj\n`, "ascii");
    chunks.push(chunk);
    offset += chunk.length;
  });
  const xrefOffset = offset;
  chunks.push(Buffer.from([
    `xref\n0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.slice(1).map((value) => `${String(value).padStart(10, "0")} 00000 n `),
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    `startxref\n${xrefOffset}`,
    "%%EOF",
  ].join("\n"), "ascii"));
  return new Uint8Array(Buffer.concat(chunks));
}

function jpegDimensions(jpeg: Uint8Array) {
  let offset = 2;
  while (offset + 4 < jpeg.length) {
    if (jpeg[offset] !== 0xff) { offset++; continue; }
    const marker = jpeg[offset + 1];
    offset += 2;
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > jpeg.length) break;
    const segmentLength = (jpeg[offset] << 8) + jpeg[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > jpeg.length) break;
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      return { height: (jpeg[offset + 3] << 8) + jpeg[offset + 4], width: (jpeg[offset + 5] << 8) + jpeg[offset + 6] };
    }
    offset += segmentLength;
  }
  throw new Error("Could not read the rendered report-card image size.");
}

export async function createReportCardPdf(data: ReportCardData) {
  const numericScores = data.assessments.flatMap((assessment) => assessment.score === null ? [] : [assessment.score]);
  const average = numericScores.length
    ? Math.round(numericScores.reduce((sum, score) => sum + score, 0) / numericScores.length)
    : null;
  return createImagePdf([await renderSvg(firstPageSvg(data, average))]);
}
