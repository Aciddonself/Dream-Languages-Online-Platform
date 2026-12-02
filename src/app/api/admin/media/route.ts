import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { PDFDocument } from "pdf-lib";
import { revalidatePath, revalidateTag } from "next/cache";
import sharp from "sharp";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, siteImages } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { SITE_IMAGE_SLOTS, type SiteImageSlotId } from "@/lib/site-image-slots";
import { createDlaDigitalStampPng, createDlaDigitalStampSvg, readDlaLogoJpeg } from "@/lib/pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BUCKET = "site-media";
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const MAX_STAMP_PDF_BYTES = 15 * 1024 * 1024;
const MAX_STAMP_PDF_PAGES = 60;
const slotSchema = z.string().refine((value): value is SiteImageSlotId => SITE_IMAGE_SLOTS.some((slot) => slot.id === value));
const assignSchema = z.object({ path: z.string().regex(/^media\/[a-f0-9-]{36}\.webp$/i), slot: slotSchema, altText: z.string().trim().min(1).max(180) }).strict();

function errorResponse(error: unknown, message: string) {
  console.error(message, error instanceof Error ? error.name : "Unknown error");
  return NextResponse.json({ error: message }, { status: 500 });
}

function isValidStampDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export async function GET(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const url = new URL(request.url);
    if (url.searchParams.has("stampAsset")) {
      if (!["admin", "super_admin", "head_academics"].includes(actor.role)) return NextResponse.json({ error: "Only Admin or the Head of Academics can issue official DLA stamps." }, { status: 403 });
      const date = url.searchParams.get("date") ?? "";
      if (!isValidStampDate(date)) return NextResponse.json({ error: "Choose a valid stamp date." }, { status: 400 });
      const stampInkValue = url.searchParams.get("stampInk");
      const dateInkValue = url.searchParams.get("dateInk");
      const stampInk = stampInkValue && /^#[\da-f]{6}$/i.test(stampInkValue) ? stampInkValue : "#173f8a";
      const dateInk = dateInkValue && /^#[\da-f]{6}$/i.test(dateInkValue) ? dateInkValue : "#b3141c";
      const format = url.searchParams.get("stampAsset");
      const logoJpeg = await readDlaLogoJpeg();
      const download = url.searchParams.get("download") === "1";
      const baseName = `dla-official-stamp-${date}`;
      if (format === "svg") return new Response(createDlaDigitalStampSvg(date, logoJpeg, { stampInk, dateInk }), { headers: {
        "Content-Type": "image/svg+xml; charset=utf-8", "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${baseName}.svg"`, "Cache-Control": "private, no-store",
      } });
      if (format !== "png") return NextResponse.json({ error: "Choose PNG or SVG stamp format." }, { status: 400 });
      const png = await createDlaDigitalStampPng(date, logoJpeg, { stampInk, dateInk });
      return new Response(png, { headers: {
        "Content-Type": "image/png", "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${baseName}.png"`, "Cache-Control": "private, no-store",
      } });
    }
    if ((actor.role !== "super_admin" && actor.role !== "admin")) return NextResponse.json({ error: "School administrator access required" }, { status: 403 });
    const storage = createSupabaseAdminClient().storage.from(BUCKET);
    const [{ data: files, error: listError }, currentRows] = await Promise.all([
      storage.list("media", { limit: 100, sortBy: { column: "created_at", order: "desc" } }),
      db.select().from(siteImages),
    ]);
    const current = currentRows as Array<{ slot: SiteImageSlotId; storagePath: string; altText: string; updatedAt: Date }>;
    if (listError) return NextResponse.json({ error: "Could not open the media library. Confirm the site-media bucket migration has been applied." }, { status: 503 });
    const assets = (files ?? []).filter((file) => file.id).map((file) => {
      const path = `media/${file.name}`;
      return { path, name: file.name, url: storage.getPublicUrl(path).data.publicUrl, createdAt: file.created_at ?? null };
    });
    const slots = SITE_IMAGE_SLOTS.map((slot) => {
      const saved = current.find((item) => item.slot === slot.id);
      return {
        ...slot,
        url: saved ? storage.getPublicUrl(saved.storagePath).data.publicUrl : null,
        altText: saved?.altText ?? slot.alt,
        updatedAt: saved?.updatedAt.toISOString() ?? null,
      };
    });
    return NextResponse.json({ assets, slots });
  } catch (error) {
    return errorResponse(error, "Could not load the website media library.");
  }
}

export async function POST(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    if (request.headers.get("x-dla-document-stamp") === "1") {
      if (!["admin", "super_admin", "head_academics"].includes(actor.role)) return NextResponse.json({ error: "Only Admin or the Head of Academics can issue official DLA stamps." }, { status: 403 });
      const limited = await rateLimit("official-document-stamp", actor.id, 15, "10 m");
      if (!limited.ok) return tooManyRequests(limited.retryAfter);
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File) || file.size < 8 || file.size > MAX_STAMP_PDF_BYTES) return NextResponse.json({ error: "Choose a PDF file smaller than 15 MB." }, { status: 400 });
      if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) return NextResponse.json({ error: "Only PDF documents can be stamped directly. Download the transparent PNG to place the stamp in Word documents." }, { status: 415 });
      const date = String(form.get("date") ?? "");
      if (!isValidStampDate(date)) return NextResponse.json({ error: "Choose a valid stamp date." }, { status: 400 });
      const stampInkValue = String(form.get("stampInk") ?? "");
      const dateInkValue = String(form.get("dateInk") ?? "");
      const stampInk = /^#[\da-f]{6}$/i.test(stampInkValue) ? stampInkValue : "#173f8a";
      const dateInk = /^#[\da-f]{6}$/i.test(dateInkValue) ? dateInkValue : "#b3141c";
      const everyPage = form.get("everyPage") === "true";
      const rawPdf = new Uint8Array(await file.arrayBuffer());
      if (Buffer.from(rawPdf.subarray(0, 5)).toString("ascii") !== "%PDF-") return NextResponse.json({ error: "The selected file is not a valid PDF." }, { status: 415 });
      let stampedPdf: Buffer;
      let pagesStamped = 0;
      try {
        const document = await PDFDocument.load(rawPdf, { updateMetadata: false });
        const pages = document.getPages();
        if (!pages.length || pages.length > MAX_STAMP_PDF_PAGES) return NextResponse.json({ error: `Choose a PDF with between 1 and ${MAX_STAMP_PDF_PAGES} pages.` }, { status: 400 });
        const logoJpeg = await readDlaLogoJpeg();
        const stampPng = await createDlaDigitalStampPng(date, logoJpeg, { stampInk, dateInk });
        const stampImage = await document.embedPng(stampPng);
        const pagesToStamp = everyPage ? pages : [pages[0]];
        for (const page of pagesToStamp) {
          const { width, height } = page.getSize();
          const size = Math.min(138, width * 0.28, height * 0.28);
          page.drawImage(stampImage, { x: Math.max(18, width - size - 30), y: 28, width: size, height: size, opacity: 0.92 });
        }
        document.setModificationDate(new Date());
        document.setProducer("Dream Languages Uganda LMS");
        document.setSubject(`Official DLA stamp dated ${date}`);
        pagesStamped = pagesToStamp.length;
        stampedPdf = Buffer.from(await document.save());
      } catch (error) {
        console.error("Official document stamping failed", { errorName: error instanceof Error ? error.name : "Unknown" });
        return NextResponse.json({ error: "This PDF could not be opened for stamping. It may be password protected or damaged." }, { status: 422 });
      }
      try {
        await db.insert(auditLogs).values({
          actorId: actor.id, action: "stamp_uploaded_pdf", entityType: "document", entityId: null,
          after: { originalName: file.name.slice(0, 180), stampedDate: date, stampInk, dateInk, everyPage, pagesStamped },
        });
      } catch (error) {
        console.error("Official PDF stamp audit failed", { errorName: error instanceof Error ? error.name : "Unknown" });
        return NextResponse.json({ error: "The stamp could not be issued because its audit record could not be saved. Please try again." }, { status: 503 });
      }
      const baseName = file.name.replace(/\.pdf$/i, "").replace(/[^\w.-]+/g, "-").slice(0, 100) || "document";
      return new Response(new Uint8Array(stampedPdf), { headers: {
        "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${baseName}-DLA-stamped-${date}.pdf"`,
        "X-Stamped-Pages": String(pagesStamped), "Cache-Control": "private, no-store",
      } });
    }
    if ((actor.role !== "super_admin" && actor.role !== "admin")) return NextResponse.json({ error: "School administrator access required" }, { status: 403 });
    const limited = await rateLimit("admin-media", actor.id, 20, "10 m");
    if (!limited.ok) return tooManyRequests(limited.retryAfter);

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size < 1 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "Choose an image smaller than 12 MB." }, { status: 400 });
    }
    const acceptedTypes = ["image/jpeg", "image/png", "image/webp", "image/avif"];
    if (!acceptedTypes.includes(file.type)) {
      return NextResponse.json({ error: "Use a JPG, PNG, WebP, or AVIF image." }, { status: 415 });
    }
    const raw = Buffer.from(await file.arrayBuffer());
    const image = sharp(raw, { limitInputPixels: 32_000_000 });
    const metadata = await image.metadata();
    if (!metadata.width || !metadata.height || !["jpeg", "png", "webp", "avif"].includes(metadata.format ?? "")) {
      return NextResponse.json({ error: "This file is not a supported image." }, { status: 415 });
    }
    const webp = await sharp(raw, { limitInputPixels: 32_000_000 })
      .rotate()
      .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 86, effort: 4 })
      .toBuffer();
    if (webp.byteLength > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "The optimized image is still too large. Choose a smaller image." }, { status: 413 });

    const rawSlot = form.get("slot");
    const slot = rawSlot === "none" || rawSlot === null ? null : slotSchema.safeParse(rawSlot);
    if (slot && slot !== null && !slot.success) return NextResponse.json({ error: "Choose a valid website image location." }, { status: 400 });
    const selectedSlot = slot && slot !== null ? slot.data : null;
    const altText = String(form.get("altText") ?? "").trim();
    if (selectedSlot && (!altText || altText.length > 180)) {
      return NextResponse.json({ error: "Add a short description for accessibility before replacing this image." }, { status: 400 });
    }

    const storagePath = `media/${randomUUID()}.webp`;
    const storage = createSupabaseAdminClient().storage.from(BUCKET);
    const { error: uploadError } = await storage.upload(storagePath, webp, {
      contentType: "image/webp",
      cacheControl: "31536000",
      upsert: false,
    });
    if (uploadError) return NextResponse.json({ error: "Image upload failed. Confirm the site-media bucket is available in Supabase." }, { status: 502 });

    try {
      if (selectedSlot) {
        await db.insert(siteImages).values({ slot: selectedSlot, storagePath, altText, updatedBy: actor.id, updatedAt: new Date() })
          .onConflictDoUpdate({
            target: siteImages.slot,
            set: { storagePath, altText, updatedBy: actor.id, updatedAt: new Date() },
          });
      }
      await db.insert(auditLogs).values({
        actorId: actor.id,
        action: selectedSlot ? "replace_site_image" : "upload_site_media",
        entityType: "site_media",
        after: { slot: selectedSlot, storagePath },
      });
    } catch (error) {
      await storage.remove([storagePath]).catch(() => undefined);
      throw error;
    }

    revalidatePath("/");
    revalidatePath("/about");
    revalidatePath("/courses");
    revalidatePath("/gallery");
    revalidatePath("/api/public/site-logo");
    revalidateTag("public-content", "max");
    return NextResponse.json({ ok: true, path: storagePath, url: storage.getPublicUrl(storagePath).data.publicUrl }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Could not save the image. Check the Supabase media bucket and database migration, then try again.");
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await getCurrentUser();
    if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    if ((actor.role !== "super_admin" && actor.role !== "admin")) return NextResponse.json({ error: "School administrator access required" }, { status: 403 });
    const limited = await rateLimit("admin-media", actor.id, 30, "10 m");
    if (!limited.ok) return tooManyRequests(limited.retryAfter);
    const parsed = assignSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Choose a valid library image, website location, and accessibility description." }, { status: 400 });
    await db.insert(siteImages).values({
      slot: parsed.data.slot,
      storagePath: parsed.data.path,
      altText: parsed.data.altText,
      updatedBy: actor.id,
      updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: siteImages.slot,
      set: { storagePath: parsed.data.path, altText: parsed.data.altText, updatedBy: actor.id, updatedAt: new Date() },
    });
    await db.insert(auditLogs).values({
      actorId: actor.id,
      action: "replace_site_image",
      entityType: "site_media",
      after: { slot: parsed.data.slot, storagePath: parsed.data.path },
    });
    revalidatePath("/");
    revalidatePath("/about");
    revalidatePath("/courses");
    revalidatePath("/gallery");
    revalidatePath("/api/public/site-logo");
    revalidateTag("public-content", "max");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Could not set this image on the website.");
  }
}
