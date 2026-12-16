import path from "node:path";
import sharp from "sharp";
import { readStudentPhoto } from "@/lib/student-photos";
import { DLA_STAMP_FONT } from "@/lib/dla-stamp-font";
import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";

export async function createStudentIdCardPdf(input: {
  name: string; registrationNumber: string; department: string; level: string; status: string;
  issued: string; photoJpeg: Uint8Array; logoJpeg: Uint8Array;
}) {
  const pdf = await PDFDocument.create();
  // ISO/IEC 7810 ID-1 card size: 85.60 × 53.98 mm.
  const page = pdf.addPage([242.65, 153.02]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await pdf.embedJpg(input.logoJpeg);
  const photo = await pdf.embedJpg(input.photoJpeg);
  const navy = rgb(0.055, 0.16, 0.29);
  const gold = rgb(0.82, 0.63, 0.22);
  page.drawRectangle({ x: 0, y: 0, width: 242.65, height: 153.02, color: rgb(0.98, 0.97, 0.93), borderColor: navy, borderWidth: 2 });
  page.drawRectangle({ x: 0, y: 129, width: 242.65, height: 24, color: navy });
  page.drawImage(logo, { x: 8, y: 133, width: 30, height: 16 });
  page.drawText("DREAM LANGUAGES UGANDA", { x: 42, y: 141, size: 9, font: bold, color: rgb(1, 1, 1) });
  page.drawText("STUDENT IDENTITY CARD", { x: 42, y: 132, size: 6.2, font: regular, color: gold });
  page.drawImage(photo, { x: 188, y: 46, width: 43, height: 58 });
  page.drawRectangle({ x: 188, y: 45, width: 43, height: 59, borderColor: gold, borderWidth: 1 });
  page.drawText(input.name.slice(0, 28), { x: 12, y: 111, size: 10, font: bold, color: navy });
  page.drawText("REGISTRATION NUMBER", { x: 12, y: 96, size: 5.5, font: bold, color: rgb(0.35, 0.4, 0.46) });
  page.drawText(input.registrationNumber.slice(0, 28), { x: 12, y: 87, size: 8, font: bold, color: navy });
  page.drawText(`LANGUAGE: ${input.department}`.slice(0, 35), { x: 12, y: 72, size: 6.8, font: regular, color: navy });
  page.drawText(`LEVEL: ${input.level}`.slice(0, 35), { x: 12, y: 62, size: 6.8, font: regular, color: navy });
  page.drawText(`STATUS: ${input.status.toUpperCase()}`.slice(0, 28), { x: 12, y: 31, size: 6, font: bold, color: navy });
  page.drawText(`ISSUED: ${input.issued}`, { x: 12, y: 20, size: 5.5, font: regular, color: navy });
  page.drawText("DREAM LANGUAGES UGANDA · STUDENT ID", { x: 12, y: 9, size: 5, font: regular, color: navy });
  page.drawRectangle({ x: 0, y: 0, width: 242.65, height: 4, color: gold });
  return new Uint8Array(await pdf.save());
}

export async function createDlaFormPdf(title: string, lines: string[], logoJpeg: Uint8Array) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await pdf.embedJpg(logoJpeg);
  const navy = rgb(0.055, 0.16, 0.29);
  const gold = rgb(0.82, 0.63, 0.22);
  let pageNumber = 0;
  let page = pdf.addPage([595.28, 841.89]);
  let y = 640;
  const drawPageFrame = (target: PDFPage, continued: boolean) => {
    pageNumber += 1;
    target.drawRectangle({ x: 0, y: 715, width: 595.28, height: 126.89, color: navy });
    target.drawRectangle({ x: 0, y: 710, width: 595.28, height: 5, color: gold });
    target.drawImage(logo, { x: 42, y: 751, width: 70, height: 58 });
    target.drawText("DREAM LANGUAGES UGANDA", { x: 132, y: 790, size: 18, font: bold, color: rgb(1, 1, 1) });
    target.drawText("LEARN. GROW. BELONG.", { x: 134, y: 769, size: 10, font: bold, color: gold });
    target.drawText(`${title.toUpperCase().slice(0, continued ? 34 : 48)}${continued ? " · CONTINUED" : ""}`, { x: 42, y: 678, size: 15, font: bold, color: navy, maxWidth: 511 });
    target.drawLine({ start: { x: 42, y: 664 }, end: { x: 553, y: 664 }, thickness: 1, color: gold });
    target.drawLine({ start: { x: 42, y: 54 }, end: { x: 553, y: 54 }, thickness: 1, color: gold });
    target.drawText("Dream Languages And Adult Literacy Uganda Limited · Kampala, Uganda", { x: 42, y: 36, size: 7.5, font: regular, color: rgb(0.35, 0.4, 0.46) });
    target.drawText("dreamlanguagesug.online", { x: 410, y: 36, size: 7.5, font: regular, color: navy });
    target.drawText(`${pageNumber}`, { x: 535, y: 36, size: 8, font: bold, color: navy });
  };
  const nextPage = () => {
    page = pdf.addPage([595.28, 841.89]);
    drawPageFrame(page, true);
    y = 640;
  };
  const drawBodyLine = (value: string) => {
    if (y < 70) nextPage();
    page.drawText(value, { x: 44, y, size: 9.5, font: regular, color: navy, maxWidth: 510 });
    y -= 15;
  };
  drawPageFrame(page, false);
  for (const rawLine of lines) {
    if (!rawLine.trim()) { y -= 8; continue; }
    const words = rawLine.split(/\s+/); let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (regular.widthOfTextAtSize(next, 9.5) > 510 && current) {
        drawBodyLine(current);
        current = word;
      } else current = next;
    }
    if (current) drawBodyLine(current);
  }
  return new Uint8Array(await pdf.save());
}

function pdfText(value: string) {
  return value
    .replace(/[^\x20-\x7e]/g, "?")
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)");
}

function getJpegInfo(jpeg: Uint8Array) {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 < jpeg.length) {
    if (jpeg[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = jpeg[offset + 1];
    offset += 2;
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > jpeg.length) return null;
    const segmentLength = (jpeg[offset] << 8) + jpeg[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > jpeg.length) return null;
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      if (segmentLength < 8) return null;
      const height = (jpeg[offset + 3] << 8) + jpeg[offset + 4];
      const width = (jpeg[offset + 5] << 8) + jpeg[offset + 6];
      const components = jpeg[offset + 7];
      if (width > 0 && height > 0 && [1, 3].includes(components)) return { width, height, colorSpace: components === 1 ? "DeviceGray" : "DeviceRGB" };
      return null;
    }
    if (marker === 0xda) return null;
    offset += segmentLength;
  }
  return null;
}

export async function readProfilePhotoJpeg(storageKey: string | null | undefined) {
  if (!storageKey) return undefined;
  if (!/^[a-f0-9-]{36}\.(jpg|png|webp)$/i.test(storageKey)) {
    throw new Error("The stored profile photo key is invalid.");
  }
  if (!storageKey.toLowerCase().endsWith(".jpg")) return undefined;
  const jpeg = await readStudentPhoto(storageKey);
  if (!getJpegInfo(jpeg)) throw new Error("The stored profile photo is not a supported JPEG image.");
  return jpeg;
}

export async function readDlaLogoJpeg() {
  const logo = await sharp(path.join(process.cwd(), "public", "dla-logo.png"))
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 90 })
    .toBuffer();
  if (!getJpegInfo(logo)) throw new Error("The DLA logo could not be prepared for the PDF.");
  return new Uint8Array(logo);
}

export async function readReportCardLogoJpeg() {
  const logo = await sharp(path.join(process.cwd(), "public", "report-card-logo.png"))
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 92 })
    .toBuffer();
  if (!getJpegInfo(logo)) throw new Error("The report-card logo could not be prepared for the PDF.");
  return new Uint8Array(logo);
}

export async function readReportCardWatermarkPng() {
  const watermark = await sharp(path.join(process.cwd(), "public", "report-card-watermark.png"))
    .png()
    .toBuffer();
  return new Uint8Array(watermark);
}

function stampLabel(date: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new Error("Choose a valid stamp date.");
  const parsed = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new Error("Choose a valid stamp date.");
  const month = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(parsed).toUpperCase();
  return `${match[3]} ${month} ${match[1]}`;
}

function stampColor(value: string | undefined, fallback: string) {
  return value && /^#[\da-f]{6}$/i.test(value) ? value : fallback;
}

function stampGlyph(char: string, fill: string, x: number, y: number, scale: number, advance: number, rotation = 0) {
  const glyph = DLA_STAMP_FONT.glyphs[char as keyof typeof DLA_STAMP_FONT.glyphs] ?? DLA_STAMP_FONT.glyphs["."];
  if (!glyph.path) return "";
  const transform = `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rotation.toFixed(2)}) scale(${scale.toFixed(5)} -${scale.toFixed(5)}) translate(${(-advance / 2).toFixed(2)} 0)`;
  const d = glyph.path;
  // Outline the glyphs enough to survive small PDF placement and ordinary printers.
  const strokeWidth = (DLA_STAMP_FONT.unitsPerEm * 0.045).toFixed(2);
  return `<path d="${d}" fill="${fill}" stroke="${fill}" stroke-width="${strokeWidth}" stroke-linejoin="round" transform="${transform}"/>`;
}

function stampText(value: string, centerX: number, baselineY: number, size: number, fill: string, maxWidth = 520) {
  const chars = [...value.toUpperCase()];
  const advances = chars.map((char) => DLA_STAMP_FONT.glyphs[char as keyof typeof DLA_STAMP_FONT.glyphs]?.advance ?? DLA_STAMP_FONT.glyphs[" "].advance);
  const tracking = DLA_STAMP_FONT.unitsPerEm * 0.02;
  const total = advances.reduce((sum, advance) => sum + advance, 0) + Math.max(0, chars.length - 1) * tracking;
  const scale = Math.min(size / DLA_STAMP_FONT.capHeight, maxWidth / total);
  let cursor = -total / 2;
  return chars.map((char, index) => {
    const advance = advances[index];
    const output = stampGlyph(char, fill, centerX + (cursor + advance / 2) * scale, baselineY, scale, advance);
    cursor += advance + tracking;
    return output;
  }).join("");
}

function stampArcText(value: string, radius: number, startDegrees: number, endDegrees: number, size: number, fill: string, bottom = false) {
  const chars = [...value.toUpperCase()];
  const scale = size / DLA_STAMP_FONT.capHeight;
  const advances = chars.map((char) => DLA_STAMP_FONT.glyphs[char as keyof typeof DLA_STAMP_FONT.glyphs]?.advance ?? DLA_STAMP_FONT.glyphs[" "].advance);
  const tracking = DLA_STAMP_FONT.unitsPerEm * 0.04;
  const total = advances.reduce((sum, advance) => sum + advance, 0) + Math.max(0, chars.length - 1) * tracking;
  let distance = -total / 2;
  const centerDegrees = (startDegrees + endDegrees) / 2;
  return chars.map((char, index) => {
    const advance = advances[index];
    const offset = distance + advance / 2;
    const angle = centerDegrees + (bottom ? -offset : offset) * scale / radius * 180 / Math.PI;
    const radians = angle * Math.PI / 180;
    const x = 300 + radius * Math.cos(radians);
    const y = 300 + radius * Math.sin(radians);
    const rotation = bottom ? angle - 90 : angle + 90;
    const glyph = stampGlyph(char, fill, x, y, scale, advance, rotation);
    distance += advance + tracking;
    return glyph;
  }).join("");
}

export function createDlaDigitalStampSvg(date: string, logoJpeg: Uint8Array, colors?: { stampInk?: string; dateInk?: string }) {
  const stampDate = stampLabel(date);
  const stampInk = stampColor(colors?.stampInk, "#173f8a");
  const dateInk = stampColor(colors?.dateInk, "#b3141c");
  const logo = Buffer.from(logoJpeg).toString("base64");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
    <g fill="none" stroke="${stampInk}"><circle cx="300" cy="300" r="292" stroke-width="10"/><circle cx="300" cy="300" r="279" stroke-width="3"/><circle cx="300" cy="300" r="231" stroke-width="5"/></g>
    <g>${stampArcText("DREAM LANGUAGES UGANDA", 254, 204, 336, 20, stampInk)}${stampArcText("LEARN. GROW. BELONG", 254, 156, 24, 16, stampInk, true)}</g>
    <path d="M45 295l5 11 12 1-9 8 3 12-11-7-10 7 3-12-9-8 12-1zM555 295l5 11 12 1-9 8 3 12-11-7-10 7 3-12-9-8 12-1z" fill="${stampInk}"/>
    <image href="data:image/jpeg;base64,${logo}" x="195" y="100" width="210" height="148" preserveAspectRatio="xMidYMid meet"/>
    <rect x="115" y="264" width="370" height="70" rx="8" fill="none" stroke="${dateInk}" stroke-width="7"/>
    ${stampText(stampDate, 300, 316, 30, dateInk, 340)}
    ${stampText("Lifelong Training For All Ages", 300, 357, 12.5, stampInk, 420)}
    ${stampText("P.O Box 123526, Kampala-GPO", 300, 378, 10.5, stampInk, 400)}
    ${stampText("+256 775 566 832 / +256 742 259 976", 300, 398, 9, stampInk, 390)}
    ${stampText("info@dreamlanguagesug.com", 300, 418, 9, stampInk, 370)}
    ${stampText("info@dreamlanguagesug.online", 300, 438, 9, stampInk, 350)}
    ${stampText("www.dreamlanguagesug.com", 300, 458, 8.5, stampInk, 320)}
    ${stampText("www.dreamlanguagesug.online", 300, 477, 8.5, stampInk, 280)}
  </svg>`;
  return svg;
}

export async function createDlaDigitalStampPng(date: string, logoJpeg: Uint8Array, colors?: { stampInk?: string; dateInk?: string }) {
  return new Uint8Array(await sharp(Buffer.from(createDlaDigitalStampSvg(date, logoJpeg, colors))).resize(1200, 1200).png().toBuffer());
}

export async function createDlaDigitalStampJpeg(date: string, logoJpeg: Uint8Array) {
  const svg = createDlaDigitalStampSvg(date, logoJpeg);
  const image = await sharp(Buffer.from(svg)).flatten({ background: "#ffffff" }).resize(600, 600).jpeg({ quality: 92 }).toBuffer();
  if (!getJpegInfo(image)) throw new Error("The DLA digital stamp could not be rendered.");
  return new Uint8Array(image);
}

export function isProfilePhotoJpeg(jpeg: Uint8Array) {
  return getJpegInfo(jpeg) !== null;
}

export type PdfStamp = {
  stamperName: string;
  stamperTitle: string;
  date: string;
  logoJpeg: Uint8Array;
  sealJpeg?: Uint8Array;
};

export function createTextPdf(title: string, lines: string[], portraitJpeg?: Uint8Array, stamp?: PdfStamp) {
  const maxLineLength = portraitJpeg ? 64 : 88;
  const wrappedLines = lines.flatMap((line) => {
    const words = line.split(/\s+/);
    const wrapped: string[] = [];
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (next.length > maxLineLength && current) {
        wrapped.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    wrapped.push(current);
    return wrapped;
  });
  const pageCapacity = stamp ? 38 : 44;
  const pageLines = [title, ...wrappedLines].reduce<string[][]>((all, line, index) => {
    const page = Math.floor(index / pageCapacity);
    all[page] ??= [];
    all[page].push(line);
    return all;
  }, []);

  const portraitInfo = portraitJpeg ? getJpegInfo(portraitJpeg) : null;
  const includePortrait = Boolean(portraitInfo && portraitJpeg);
  const imageObjectStart = 4 + pageLines.length * 2;
  const portraitObjectId = includePortrait ? imageObjectStart : null;
  const logoObjectId = stamp ? imageObjectStart + (includePortrait ? 1 : 0) : null;
  const pages: string[] = [];

  for (const [pageIndex, contentLines] of pageLines.entries()) {
    const photo = includePortrait && pageIndex === 0 ? "q 60 0 0 72 490 720 cm /Portrait Do Q\n" : "";
    const stampPanel = stamp && pageIndex === pageLines.length - 1
      ? [
          "q 0.05 0.25 0.42 RG 1 w 48 30 500 78 re S Q",
          "q 68 0 0 68 55 35 cm /DlaLogo Do Q",
          "BT",
          "/F1 9 Tf",
          "140 91 Td",
          "(OFFICIAL DLA DIGITAL STAMP) Tj",
          "/F1 10 Tf",
          "0 -17 Td",
          `(Date: ${pdfText(stamp.date)}) Tj`,
          "0 -15 Td",
          `(Stamped by: ${pdfText(stamp.stamperName.replace(/\s+Taban\s*$/i, ""))}) Tj`,
          "0 -15 Td",
          `(Title: ${pdfText(stamp.stamperTitle)}) Tj`,
          "ET",
        ].join("\n")
      : "";
    const stream = [
      photo,
      "BT",
      "/F1 18 Tf",
      "48 790 Td",
      `(${pdfText(contentLines[0] ?? title)}) Tj`,
      "/F1 11 Tf",
      ...contentLines.slice(1).flatMap((line) => ["0 -16 Td", `(${pdfText(line)}) Tj`]),
      "ET",
      stampPanel,
    ].join("\n");
    pages.push(stream);
  }

  const objects: (string | Buffer)[] = [];
  const pageObjectIds = pages.map((_, index) => 4 + index * 2);
  const pageObjectIdsWithRefs = pageObjectIds.map((id) => `${id} 0 R`);
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push(`<< /Type /Pages /Kids [${pageObjectIdsWithRefs.join(" ")}] /Count ${pages.length} >>`);
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");

  pages.forEach((stream, index) => {
    const pageId = pageObjectIds[index];
    const contentId = pageId + 1;
    const width = Buffer.byteLength(stream, "ascii");
    const imageResources = [
      includePortrait && index === 0 ? `/Portrait ${portraitObjectId} 0 R` : "",
      stamp && index === pageLines.length - 1 ? `/DlaLogo ${logoObjectId} 0 R` : "",
    ].filter(Boolean);
    const imageResource = imageResources.length ? `/XObject << ${imageResources.join(" ")} >>` : "";
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> ${imageResource} >> /Contents ${contentId} 0 R >>`);
    objects.push(`<< /Length ${width} >>\nstream\n${stream}\nendstream`);
  });

  if (portraitInfo && portraitJpeg) {
    const imageHeader = Buffer.from(
      `<< /Type /XObject /Subtype /Image /Width ${portraitInfo.width} /Height ${portraitInfo.height} /ColorSpace /${portraitInfo.colorSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length ${portraitJpeg.byteLength} >>\nstream\n`,
      "ascii",
    );
    objects.push(Buffer.concat([imageHeader, Buffer.from(portraitJpeg), Buffer.from("\nendstream", "ascii")]));
  }
  if (stamp) {
    const stampImage = stamp.sealJpeg ?? stamp.logoJpeg;
    const logoInfo = getJpegInfo(stampImage);
    if (!logoInfo) throw new Error("The DLA digital stamp is not a supported JPEG image.");
    const imageHeader = Buffer.from(
      `<< /Type /XObject /Subtype /Image /Width ${logoInfo.width} /Height ${logoInfo.height} /ColorSpace /${logoInfo.colorSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length ${stampImage.byteLength} >>\nstream\n`,
      "ascii",
    );
    objects.push(Buffer.concat([imageHeader, Buffer.from(stampImage), Buffer.from("\nendstream", "ascii")]));
  }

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
  const xref = [
    `xref\n0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.slice(1).map((value) => `${String(value).padStart(10, "0")} 00000 n `),
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    `startxref\n${xrefOffset}`,
    "%%EOF",
  ].join("\n");
  chunks.push(Buffer.from(`${xref}\n`, "ascii"));
  return new Uint8Array(Buffer.concat(chunks));
}

export type PaymentReceiptPdfData = {
  receiptNumber: string;
  studentName: string;
  registrationNumber: string;
  invoiceNumber: string;
  amount: string;
  method: string;
  reference: string;
  paidAt: string;
  issuedAt: string;
  logoJpeg: Uint8Array;
  stampJpeg: Uint8Array;
  studentPhotoJpeg?: Uint8Array;
};

/** Branded, single page payment receipt matching the DLA report document identity. */
export function createPaymentReceiptPdf(data: PaymentReceiptPdfData) {
  const logo = getJpegInfo(data.logoJpeg);
  if (!logo) throw new Error("The receipt logo is invalid.");
  const stamp = getJpegInfo(data.stampJpeg);
  if (!stamp) throw new Error("The official DLA receipt stamp is invalid.");
  const studentPhoto = data.studentPhotoJpeg ? getJpegInfo(data.studentPhotoJpeg) : null;

  const commands: string[] = [];
  const rect = (x: number, y: number, w: number, h: number, color: string) => commands.push(`${color} rg ${x} ${y} ${w} ${h} re f`);
  const line = (x1: number, y1: number, x2: number, y2: number, color = "0.82 0.85 0.89", width = 1) => commands.push(`${color} RG ${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
  const text = (value: string, x: number, y: number, size = 10, bold = false, color = "0.12 0.18 0.27") => {
    commands.push(`BT ${color} rg /${bold ? "F2" : "F1"} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${pdfText(value)}) Tj ET`);
  };

  rect(0, 675, 595, 167, "0.08 0.20 0.38");
  rect(0, 671, 595, 4, "0.82 0.63 0.22");
  commands.push("q 72 0 0 72 42 725 cm /DlaLogo Do Q");
  text("DREAM LANGUAGES UGANDA", 130, 782, 17, true, "1 1 1");
  text("LEARN. GROW. BELONG.", 131, 760, 10, true, "0.94 0.82 0.52");
  text("OFFICIAL PAYMENT RECEIPT", 42, 704, 15, true, "1 1 1");
  text("Kampala, Uganda", 430, 704, 9, false, "1 1 1");

  text("RECEIPT DETAILS", 42, 635, 10, true, "0.08 0.20 0.38");
  text(`Receipt number: ${data.receiptNumber}`, 42, 613, 10, true);
  text(`Issued: ${data.issuedAt}`, 42, 595, 9);
  text(`Payment received: ${data.paidAt}`, 42, 577, 9);

  rect(38, 430, 519, 119, "0.96 0.97 0.98");
  text("STUDENT", 55, 525, 8, true, "0.35 0.41 0.49");
  text(data.studentName.slice(0, 46), 55, 505, 12, true);
  text(`Registration number: ${data.registrationNumber}`.slice(0, 56), 55, 485, 8);
  text(`Invoice: ${data.invoiceNumber}`.slice(0, 56), 55, 467, 8);
  if (studentPhoto && data.studentPhotoJpeg) commands.push("q 55 0 0 76 485 450 cm /StudentPhoto Do Q");

  rect(38, 352, 519, 54, "0.08 0.20 0.38");
  text("TOTAL RECEIVED", 55, 385, 9, true, "0.94 0.82 0.52");
  text(data.amount, 55, 365, 17, true, "1 1 1");

  text("PAYMENT RECORD", 42, 322, 10, true, "0.08 0.20 0.38");
  line(42, 310, 553, 310, "0.08 0.20 0.38", 1.2);
  text("ITEM", 48, 290, 8, true);
  text("METHOD", 190, 290, 8, true);
  text("REFERENCE", 305, 290, 8, true);
  text("AMOUNT", 475, 290, 8, true);
  line(42, 280, 553, 280);
  text("Tuition fees", 48, 260, 8);
  text(data.method.slice(0, 17), 190, 260, 8);
  text(data.reference.slice(0, 22), 305, 260, 8);
  text(data.amount, 475, 260, 8, true);
  line(42, 248, 553, 248);
  text("Payment status: PAID", 48, 230, 8, true, "0.08 0.48 0.29");

  text("This receipt confirms payment recorded by Dream Languages Uganda.", 42, 218, 9);
  text("Keep this document for your records. Contact the finance office for questions.", 42, 202, 8);
  commands.push("q 132 0 0 132 423 112 cm /DlaStamp Do Q");
  text("Authorized finance record", 42, 108, 8, true, "0.08 0.20 0.38");
  text("System issued with the official DLA date stamp", 42, 93, 8, false, "0.35 0.41 0.49");
  line(42, 60, 553, 60, "0.82 0.63 0.22", 1.2);
  text("Dream Languages Uganda | dreamlanguagesug.online", 42, 43, 8, false, "0.35 0.41 0.49");

  const stream = commands.join("\n");
  const objects: (string | Buffer)[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [5 0 R] /Count 1 >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /DlaLogo 7 0 R /DlaStamp 8 0 R${studentPhoto ? " /StudentPhoto 9 0 R" : ""} >> >> /Contents 6 0 R >>`,
    `<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`,
  ];
  const logoHeader = Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /${logo.colorSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length ${data.logoJpeg.byteLength} >>\nstream\n`, "ascii");
  objects.push(Buffer.concat([logoHeader, Buffer.from(data.logoJpeg), Buffer.from("\nendstream", "ascii")]));
  const stampHeader = Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${stamp.width} /Height ${stamp.height} /ColorSpace /${stamp.colorSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length ${data.stampJpeg.byteLength} >>\nstream\n`, "ascii");
  objects.push(Buffer.concat([stampHeader, Buffer.from(data.stampJpeg), Buffer.from("\nendstream", "ascii")]));
  if (studentPhoto && data.studentPhotoJpeg) {
    const photoHeader = Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${studentPhoto.width} /Height ${studentPhoto.height} /ColorSpace /${studentPhoto.colorSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length ${data.studentPhotoJpeg.byteLength} >>\nstream\n`, "ascii");
    objects.push(Buffer.concat([photoHeader, Buffer.from(data.studentPhotoJpeg), Buffer.from("\nendstream", "ascii")]));
  }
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
  const xref = [`xref\n0 ${objects.length + 1}`, "0000000000 65535 f ", ...offsets.slice(1).map((value) => `${String(value).padStart(10, "0")} 00000 n `), `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>`, `startxref\n${xrefOffset}`, "%%EOF"].join("\n");
  chunks.push(Buffer.from(`${xref}\n`, "ascii"));
  return new Uint8Array(Buffer.concat(chunks));
}
