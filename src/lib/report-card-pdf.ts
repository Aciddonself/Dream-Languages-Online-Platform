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
  const skillRowHeight = Math.max(10, Math.min(25, 100 / Math.max(resultsRows.length, 1)));
  const skillFontSize = Math.max(6.5, Math.min(9.2, skillRowHeight * 0.36));
  const assessmentsSvg = resultsRows.map((result, index) => {
    const rowY = 326 + index * skillRowHeight;
    const fill = index % 2 ? "#f4f7fc" : "#ffffff";
    return [
      `<rect x="51" y="${rowY}" width="493" height="${skillRowHeight}" fill="${fill}" fill-opacity="0.84"/>`,
      `<line x1="51" y1="${rowY + skillRowHeight}" x2="544" y2="${rowY + skillRowHeight}" stroke="${NAVY}" stroke-width="0.7"/>`,
      text(fitToWidth(result.title, 319, skillFontSize), 65, rowY + skillRowHeight * 0.72, skillFontSize),
      text(String(result.score), 423, rowY + skillRowHeight * 0.72, skillFontSize, BODY, 400, "middle"),
      text(fitToWidth(tidy(result.grade, result.score === null ? "Pending" : "—"), 84, skillFontSize), 485, rowY + skillRowHeight * 0.72, skillFontSize, BODY, 400, "middle"),
    ].join("");
  }).join("");
  const overallY = 326 + resultsRows.length * skillRowHeight;
  const overallRow = [
    `<rect x="51" y="${overallY}" width="493" height="25" fill="${PALE_BLUE}" fill-opacity="0.9"/>`,
    `<line x1="51" y1="${overallY + 25}" x2="544" y2="${overallY + 25}" stroke="${NAVY}" stroke-width="0.7"/>`,
    text(data.departmentCode === "GER" ? "Summe" : "Overall Result", 65, overallY + 16, 9.5, NAVY, 700),
    text(average === null ? "Pending" : `${average}%`, 423, overallY + 16, 9.2, NAVY, 700, "middle"),
    text(tidy(data.finalGrade, "Pending"), 485, overallY + 16, 8.8, NAVY, 700, "middle"),
  ].join("");
  const academicBottom = overallY + 25;
  const sectionsY = Math.max(447, academicBottom + 10);
  const finalY = sectionsY + 150;
  const gradingY = finalY + 32;
  const signatureY = gradingY + 58;
  const commentWidth = 245;
  const commentSize = 7.2;
  const strengthsLines = wrapToWidth(tidy(data.strengths), commentWidth, commentSize, 2);
  const improvementLines = wrapToWidth(tidy(data.areasForImprovement), commentWidth, commentSize, 2);
  const commentRecommendation = wrapToWidth(tidy(data.recommendation), commentWidth, commentSize, 2);
  const commentsSvg = [
    text("Teacher’s Comments", 287, sectionsY + 17, 10.2, "#ffffff", 700),
    text("Strengths", 284, sectionsY + 37, 8.2, NAVY, 700),
    textLines(strengthsLines, 284, sectionsY + 50, commentSize, 8.5, BODY),
    `<line x1="284" y1="${sectionsY + 66}" x2="529" y2="${sectionsY + 66}" stroke="#8191a8" stroke-width="0.55"/>`,
    text("Areas for improvement", 284, sectionsY + 81, 8.2, NAVY, 700),
    textLines(improvementLines, 284, sectionsY + 94, commentSize, 8.5, BODY),
    `<line x1="284" y1="${sectionsY + 110}" x2="529" y2="${sectionsY + 110}" stroke="#8191a8" stroke-width="0.55"/>`,
    text("Recommendation", 284, sectionsY + 125, 8.2, NAVY, 700),
    textLines(commentRecommendation, 284, sectionsY + 138, commentSize, 8.5, BODY),
    text("Full comments continue on the next page.", 284, sectionsY + 154, 6.4, MUTED),
  ].join("");
  const germanGrades = data.departmentCode === "GER";
  const gradingHeaders = germanGrades ? ["90-100", "80-89", "70-79", "60-69", "50-59", "0-49"] : ["80-100", "70-79", "60-69", "50-59", "0-49"];
  const gradingLabels = germanGrades ? ["Sehr gut", "Gut", "Befriedigend", "Ausreichend", "Mangelhaft", "Ungenügend"] : ["Very Good", "Good", "Satisfactory", "Pass", "Fail"];
  const gradingCells = gradingHeaders.map((value, index) => {
    const cellWidth = 493 / gradingHeaders.length;
    const x = 51 + index * cellWidth;
    return [
      `<rect x="${x}" y="${gradingY + 37}" width="${cellWidth}" height="19" fill="${index % 2 ? "#f2f6fb" : "#ffffff"}"/>`,
      text(value, x + cellWidth / 2, gradingY + 32, 8, "#ffffff", 700, "middle"),
      text(gradingLabels[index], x + cellWidth / 2, gradingY + 51, 7.1, BODY, 400, "middle"),
      `<line x1="${x}" y1="${gradingY + 18}" x2="${x}" y2="${gradingY + 56}" stroke="${NAVY}" stroke-width="0.55"/>`,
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
    ${text(data.departmentCode === "GER" ? "Note" : "Grade", 485, 319, 9, "#ffffff", 700, "middle")}
    ${assessmentsSvg}
    ${overallRow}
    <rect x="51" y="326" width="493" height="${academicBottom - 326}" rx="5" fill="none" stroke="${NAVY}" stroke-width="0.9"/>
    <line x1="389" y1="304" x2="389" y2="${academicBottom}" stroke="${NAVY}" stroke-width="0.55"/>
    <line x1="454" y1="304" x2="454" y2="${academicBottom}" stroke="${NAVY}" stroke-width="0.55"/>
    <rect x="51" y="${sectionsY}" width="210" height="158" rx="7" fill="#ffffff" fill-opacity="0.84" stroke="${NAVY}" stroke-width="0.9"/>
    <path d="M58 ${sectionsY}h196a7 7 0 0 1 7 7v15h-210v-15a7 7 0 0 1 7-7z" fill="${NAVY}"/>
    ${text("Attendance Summary", 62, sectionsY + 17, 9.4, "#ffffff", 700)}
    ${text("Total Classes:", 62, sectionsY + 43, 8.5)}
    ${text(String(data.attendance.total), 250, sectionsY + 43, 8.5, BODY, 600, "end")}
    <line x1="51" y1="${sectionsY + 48}" x2="261" y2="${sectionsY + 48}" stroke="${NAVY}" stroke-width="0.5"/>
    ${text("Classes Attended:", 62, sectionsY + 68, 8.5)}
    ${text(String(data.attendance.attended), 250, sectionsY + 68, 8.5, BODY, 600, "end")}
    <line x1="51" y1="${sectionsY + 73}" x2="261" y2="${sectionsY + 73}" stroke="${NAVY}" stroke-width="0.5"/>
    ${text("Classes Missed:", 62, sectionsY + 93, 8.5)}
    ${text(String(data.attendance.missed), 250, sectionsY + 93, 8.5, BODY, 600, "end")}
    <line x1="51" y1="${sectionsY + 98}" x2="261" y2="${sectionsY + 98}" stroke="${NAVY}" stroke-width="0.5"/>
    ${text("Attendance Rate:", 62, sectionsY + 119, 8.5)}
    ${text(`${data.attendance.rate}%`, 250, sectionsY + 119, 8.5, BODY, 600, "end")}
    <rect x="271" y="${sectionsY}" width="273" height="158" rx="7" fill="#ffffff" fill-opacity="0.84" stroke="${NAVY}" stroke-width="0.9"/>
    <path d="M278 ${sectionsY}h259a7 7 0 0 1 7 7v15h-273v-15a7 7 0 0 1 7-7z" fill="${NAVY}"/>
    ${commentsSvg}
    <rect x="51" y="${finalY}" width="493" height="35" rx="8" fill="${PALE_BLUE}"/>
    ${text("Final Grade:", 115, finalY + 22, 10, NAVY, 700, "middle")}
    <rect x="181" y="${finalY + 5}" width="93" height="25" rx="6" fill="#ffffff" stroke="${NAVY}" stroke-width="0.9"/>
    ${text(limit(tidy(data.finalGrade, "Pending"), 13), 227.5, finalY + 21, 8.5, NAVY, 700, "middle")}
    ${text("Status:", 332, finalY + 22, 10, NAVY, 700, "middle")}
    <rect x="361" y="${finalY + 5}" width="110" height="25" rx="6" fill="#ffffff" stroke="${NAVY}" stroke-width="0.9"/>
    ${text(limit(tidy(data.status, "Pending"), 16), 416, finalY + 21, 8, NAVY, 700, "middle")}
    ${text("GRADING KEY", 51, gradingY + 11, 9, NAVY, 700)}
    <rect x="51" y="${gradingY + 18}" width="493" height="38" rx="4" fill="${NAVY}"/>
    ${gradingCells}
    <rect x="51" y="${signatureY}" width="493" height="130" rx="7" fill="#ffffff" stroke="${NAVY}" stroke-width="0.9"/>
    <path d="M58 ${signatureY}h479a7 7 0 0 1 7 7v14h-493v-14a7 7 0 0 1 7-7z" fill="${NAVY}"/>
    ${text("Official Approval", 66, signatureY + 15, 9, "#ffffff", 700)}
    <image href="${stampImage}" x="59" y="${signatureY + 4}" width="122" height="122" preserveAspectRatio="xMidYMid meet"/>
    ${text(limit(signerName, 42), 355, signatureY + 75, 11, NAVY, 700, "middle")}
    ${text(limit(signerTitle, 45), 355, signatureY + 97, 9.2, MUTED, 600, "middle")}
    <rect y="836" width="595.28" height="5.89" fill="${NAVY}"/>
    <rect y="833" width="595.28" height="2.5" fill="${GOLD}"/>
  </svg>`;
}

function continuationSvg(data: ReportCardData, assessments: ReportCardAssessment[], pageNumber: number) {
  const logo = dataUri(data.logoJpeg);
  const rows = assessments.map((assessment, index) => {
    const rowY = 230 + index * 34;
    const fill = index % 2 ? "#f4f7fc" : "#ffffff";
    return [
      `<rect x="51" y="${rowY}" width="493" height="34" fill="${fill}"/>`,
      text(limit(assessment.title, 63), 65, rowY + 21, 9.2),
      text(assessment.score === null ? "—" : `${assessment.score}%`, 423, rowY + 21, 9.2, BODY, 400, "middle"),
      text(tidy(assessment.grade, assessment.score === null ? "Pending" : "—"), 485, rowY + 21, 8.8, BODY, 400, "middle"),
      `<line x1="51" y1="${rowY + 34}" x2="544" y2="${rowY + 34}" stroke="${NAVY}" stroke-width="0.6"/>`,
    ].join("");
  }).join("");
  const bottom = 230 + assessments.length * 34;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="595.28" height="841.89" viewBox="0 0 595.28 841.89">
    <rect width="595.28" height="841.89" fill="#ffffff"/>
    <rect width="595.28" height="123" fill="${NAVY}"/>
    <image href="${logo}" x="48" y="19" width="84" height="84" preserveAspectRatio="xMidYMid meet"/>
    ${text("DREAM LANGUAGES UGANDA", 150, 46, 19, "#ffffff", 700)}
    ${text("AND ADULT LITERACY", 150, 64, 10.8, GOLD, 700)}
    ${text("Lifelong Training For All Ages", 150, 82, 9.2, "#dbe6f5")}
    ${text("P.O Box 123526, Kampala-GPO  |  www.dreamlanguagesug.online", 150, 99, 8.1, "#ffffff")}
    ${text("info@dreamlanguagesug.online  |  +256 775 566 832 / +256 742 259 976", 150, 112, 8.1, "#ffffff")}
    <rect y="120" width="595.28" height="5" fill="${GOLD}"/>
    ${text("ACADEMIC RESULTS", 51, 165, 12, NAVY, 700)}
    ${text("CONTINUED", 544, 165, 8.5, MUTED, 600, "end")}
    <rect x="51" y="184" width="493" height="46" rx="6" fill="${PALE_BLUE}"/>
    ${text(limit(data.studentName, 52), 67, 203, 10, NAVY, 700)}
    ${text(`Registration No.: ${limit(data.registrationNumber, 30)}`, 67, 219, 8.5, MUTED)}
    ${text(`Page ${pageNumber}`, 528, 219, 8.5, MUTED, 400, "end")}
    <rect x="51" y="230" width="493" height="28" rx="5" fill="${NAVY}"/>
    <path d="M51 250v8h493v-8" fill="${NAVY}"/>
    ${text("Assessment / Module", 205, 249, 9, "#ffffff", 700, "middle")}
    ${text("Score (%)", 423, 249, 9, "#ffffff", 700, "middle")}
    ${text("Grade", 485, 249, 9, "#ffffff", 700, "middle")}
    ${rows}
    <rect x="51" y="230" width="493" height="${bottom - 230}" rx="5" fill="none" stroke="${NAVY}" stroke-width="0.9"/>
    <line x1="389" y1="230" x2="389" y2="${bottom}" stroke="${NAVY}" stroke-width="0.55"/>
    <line x1="454" y1="230" x2="454" y2="${bottom}" stroke="${NAVY}" stroke-width="0.55"/>
    <rect y="833" width="595.28" height="2.5" fill="${GOLD}"/><rect y="836" width="595.28" height="5.89" fill="${NAVY}"/>
  </svg>`;
}

function commentsContinuationSvg(data: ReportCardData, sections: { title: string; lines: string[] }[], pageNumber: number) {
  const logo = dataUri(data.logoJpeg);
  let y = 240;
  const body: string[] = [];
  for (const section of sections) {
    body.push(text(section.title, 60, y, 11, NAVY, 700));
    y += 17;
    if (!section.lines.length) {
      body.push(text("Not recorded", 60, y, 9, MUTED));
      y += 14;
    } else {
      for (const line of section.lines) { body.push(text(line, 60, y, 9, BODY)); y += 13; }
    }
    y += 15;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="595.28" height="841.89" viewBox="0 0 595.28 841.89">
    <rect width="595.28" height="841.89" fill="#ffffff"/><rect width="595.28" height="123" fill="${NAVY}"/>
    <image href="${logo}" x="48" y="19" width="84" height="84" preserveAspectRatio="xMidYMid meet"/>
    ${text("DREAM LANGUAGES UGANDA", 150, 46, 19, "#ffffff", 700)}
    ${text("AND ADULT LITERACY", 150, 64, 10.8, GOLD, 700)}
    ${text("Lifelong Training For All Ages", 150, 82, 9.2, "#dbe6f5")}
    ${text("P.O Box 123526, Kampala-GPO  |  www.dreamlanguagesug.online", 150, 99, 8.1, "#ffffff")}
    ${text("info@dreamlanguagesug.online  |  +256 775 566 832 / +256 742 259 976", 150, 112, 8.1, "#ffffff")}
    <rect y="120" width="595.28" height="5" fill="${GOLD}"/>
    ${text("TEACHER COMMENTS AND RECOMMENDATION", 51, 165, 13, NAVY, 700)}
    <rect x="51" y="184" width="493" height="36" rx="6" fill="${PALE_BLUE}"/>
    ${text(fitToWidth(data.studentName, 335, 10), 67, 202, 10, NAVY, 700)}
    ${text(`Page ${pageNumber}`, 528, 206, 8.5, MUTED, 400, "end")}
    ${body.join("")}
    <rect y="833" width="595.28" height="2.5" fill="${GOLD}"/><rect y="836" width="595.28" height="5.89" fill="${NAVY}"/>
  </svg>`;
}

function paginateComments(data: ReportCardData) {
  const queue = [
    { title: "Strengths", value: data.strengths },
    { title: "Areas for improvement", value: data.areasForImprovement },
    { title: "Recommendation", value: data.recommendation },
  ].map(({ title, value }) => ({ title, lines: wrapCompleteToWidth(tidy(value, "Not recorded"), 475, 9) }));
  const pages: { title: string; lines: string[] }[][] = [];
  let page: { title: string; lines: string[] }[] = [];
  let usedLines = 0;
  for (const section of queue) {
    let offset = 0;
    while (offset < section.lines.length || (section.lines.length === 0 && offset === 0)) {
      const take = Math.min(37 - usedLines, section.lines.length - offset);
      if (take <= 0 && usedLines > 0) { pages.push(page); page = []; usedLines = 0; continue; }
      const lines = section.lines.slice(offset, offset + Math.max(1, take));
      page.push({ title: offset === 0 ? section.title : `${section.title} (continued)`, lines });
      usedLines += Math.max(1, lines.length) + 2;
      offset += lines.length;
      if (offset >= section.lines.length) break;
      pages.push(page); page = []; usedLines = 0;
    }
  }
  if (page.length) pages.push(page);
  return pages;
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
  const pageImages = [await renderSvg(firstPageSvg(data, average))];
  const assessmentsWithMarks = data.assessments.filter((assessment) =>
    [assessment.score, assessment.listening, assessment.speaking, assessment.writing, assessment.reading, assessment.translation, assessment.grammar]
      .some((score) => typeof score === "number"),
  );
  for (let offset = 4, page = 2; offset < assessmentsWithMarks.length; offset += 16, page++) {
    pageImages.push(await renderSvg(continuationSvg(data, assessmentsWithMarks.slice(offset, offset + 16), page)));
  }
  const commentsPages = paginateComments(data);
  const commentsStartPage = pageImages.length + 1;
  for (const [index, page] of commentsPages.entries()) {
    pageImages.push(await renderSvg(commentsContinuationSvg(data, page, commentsStartPage + index)));
  }
  return createImagePdf(pageImages);
}
