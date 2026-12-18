import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

function pdfSafe(text: string): string {
  return text.replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, "?");
}

export type SigningEvidence = {
  /** Name of the student the waiver covers (may differ from signer, e.g. guardian). */
  studentName?: string | null;
  /** IP address captured server-side at signing time. */
  ipAddress?: string | null;
  /** User agent captured server-side at signing time. */
  userAgent?: string | null;
  /** Waiver record UUID — unique reference for audit lookups. */
  waiverId?: string | null;
};

function truncateMiddle(text: string, max: number): string {
  if (text.length <= max) return text;
  const half = Math.floor((max - 1) / 2);
  return `${text.slice(0, half)}…${text.slice(text.length - half)}`;
}

export async function generateSignedWaiverPdf(opts: {
  signatureDataUrl: string | null;
  signerName: string;
  signedAt: string;
  waiverType: string;
  waiverBody?: string | null;
  gymName: string | null;
  pdfTemplateBytes?: Uint8Array | null;
  evidence?: SigningEvidence;
}): Promise<Uint8Array> {
  // ── Attempt to overlay onto the original template PDF ───────────────────
  if (opts.signatureDataUrl && opts.pdfTemplateBytes && opts.pdfTemplateBytes.length > 0) {
    try {
      const overlaid = await overlaySignatureOnTemplate({
        ...opts,
        signatureDataUrl: opts.signatureDataUrl,
        pdfTemplateBytes: opts.pdfTemplateBytes,
      });
      if (overlaid) return overlaid;
    } catch {
      // Fall through to standalone if anything goes wrong
    }
  }

  // ── Fallback: standalone signed-waiver document ──────────────────────────
  return generateStandaloneDocument(opts);
}

// ─────────────────────────────────────────────────────────────────────────────
// Overlay: load the original template PDF and stamp the signature onto its
// last page in the bottom area.
// ─────────────────────────────────────────────────────────────────────────────
async function overlaySignatureOnTemplate(opts: {
  signatureDataUrl: string;
  signerName: string;
  signedAt: string;
  waiverType: string;
  gymName: string | null;
  pdfTemplateBytes: Uint8Array;
  evidence?: SigningEvidence;
}): Promise<Uint8Array | null> {
  const doc = await PDFDocument.load(opts.pdfTemplateBytes);

  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);
  const regularFont = await doc.embedFont(StandardFonts.Helvetica);

  // Always work on the last page (where the signature line typically lives)
  const lastPage = doc.getPage(doc.getPageCount() - 1);
  const { width } = lastPage.getSize();
  const margin = 50;

  const formattedDate = new Date(opts.signedAt).toLocaleString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
    timeZoneName: "short",
  });

  // Embed signature image
  const base64 = opts.signatureDataUrl.split(",")[1];
  const sigBytes = Buffer.from(base64, "base64");
  const sigImage = opts.signatureDataUrl.startsWith("data:image/png")
    ? await doc.embedPng(sigBytes)
    : await doc.embedJpg(sigBytes);

  const maxW = width - margin * 2;
  const maxH = 90;
  const dims = sigImage.scaleToFit(maxW, maxH);

  // ── Layout from bottom of page upward (y=0 is bottom in PDF coordinates) ──
  //
  //  y=16   Legal footer
  //  y=28   Separator line
  //  y=38   "Electronically signed via MatFlow"
  //  y=54   "Signed by" label  |  "Date signed" label (right column)
  //  y=68   Signer name        |  Formatted date
  //  y=84   Separator line
  //  y=94   Bottom of signature image
  //  ...    Signature image (up to 90 pt tall)
  //  +10    "Signature" label above image
  //
  // Total height needed ≈ 94 + 90 + 20 = ~204 pt
  // White background ensures readability regardless of template content.

  const sigImageY = 94;
  const bgTop = sigImageY + dims.height + 24;

  // White background over the bottom overlay area
  lastPage.drawRectangle({
    x: margin - 10,
    y: 10,
    width: width - (margin - 10) * 2,
    height: bgTop,
    color: rgb(1, 1, 1),
    opacity: 0.93,
  });

  // "Signature" label (above the image)
  lastPage.drawText("Signature", {
    x: margin,
    y: sigImageY + dims.height + 8,
    size: 8,
    font: regularFont,
    color: rgb(0.5, 0.5, 0.5),
  });

  // Signature image
  lastPage.drawImage(sigImage, {
    x: margin,
    y: sigImageY,
    width: dims.width,
    height: dims.height,
  });

  // Border around signature
  lastPage.drawRectangle({
    x: margin - 2,
    y: sigImageY - 2,
    width: dims.width + 4,
    height: dims.height + 4,
    borderColor: rgb(0.75, 0.75, 0.75),
    borderWidth: 0.75,
  });

  // Separator between signature and metadata text
  lastPage.drawLine({
    start: { x: margin, y: 84 },
    end: { x: width - margin, y: 84 },
    thickness: 0.5,
    color: rgb(0.7, 0.7, 0.7),
  });

  // Left column: "Signed by"
  lastPage.drawText("Signed by", {
    x: margin,
    y: 74,
    size: 8,
    font: regularFont,
    color: rgb(0.5, 0.5, 0.5),
  });
  lastPage.drawText(opts.signerName, {
    x: margin,
    y: 60,
    size: 11,
    font: boldFont,
    color: rgb(0, 0, 0),
  });

  // Right column: "Date signed"
  const rightCol = Math.floor(width / 2) + margin;
  lastPage.drawText("Date signed", {
    x: rightCol,
    y: 74,
    size: 8,
    font: regularFont,
    color: rgb(0.5, 0.5, 0.5),
  });
  lastPage.drawText(formattedDate, {
    x: rightCol,
    y: 60,
    size: 8,
    font: regularFont,
    color: rgb(0, 0, 0),
  });

  // Separator above footer
  lastPage.drawLine({
    start: { x: margin, y: 48 },
    end: { x: width - margin, y: 48 },
    thickness: 0.5,
    color: rgb(0.7, 0.7, 0.7),
  });

  // "Electronically signed via MatFlow" + legal statement merged onto one line
  lastPage.drawText("Electronically signed via MatFlow — legally binding.", {
    x: margin,
    y: 38,
    size: 8,
    font: regularFont,
    color: rgb(0.4, 0.4, 0.4),
  });

  // Signing evidence lines (audit trail) — small type inside the bottom band
  const evidence = opts.evidence ?? {};
  const evidenceLine1Parts: string[] = [];
  if (evidence.studentName && evidence.studentName !== opts.signerName) {
    evidenceLine1Parts.push(`Student covered: ${pdfSafe(evidence.studentName)}`);
  }
  if (evidence.waiverId) {
    evidenceLine1Parts.push(`Ref: ${evidence.waiverId.slice(0, 8)}`);
  }
  if (evidenceLine1Parts.length > 0) {
    lastPage.drawText(evidenceLine1Parts.join("   "), {
      x: margin,
      y: 27,
      size: 7,
      font: regularFont,
      color: rgb(0.55, 0.55, 0.55),
    });
  }

  const evidenceLine2Parts: string[] = [];
  if (evidence.ipAddress) {
    evidenceLine2Parts.push(`Signed from IP ${pdfSafe(evidence.ipAddress)}`);
  }
  if (evidence.userAgent) {
    evidenceLine2Parts.push(pdfSafe(truncateMiddle(evidence.userAgent, 70)));
  }
  if (evidenceLine2Parts.length > 0) {
    lastPage.drawText(evidenceLine2Parts.join("  ·  "), {
      x: margin,
      y: 16,
      size: 7,
      font: regularFont,
      color: rgb(0.55, 0.55, 0.55),
    });
  }

  return doc.save();
}

// ─────────────────────────────────────────────────────────────────────────────
// Fallback: generate a clean standalone document (original behaviour).
// ─────────────────────────────────────────────────────────────────────────────
async function generateStandaloneDocument(opts: {
  signatureDataUrl: string | null;
  signerName: string;
  signedAt: string;
  waiverType: string;
  waiverBody?: string | null;
  gymName: string | null;
  evidence?: SigningEvidence;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const PAGE_W = 612;
  const PAGE_H = 792; // US Letter
  // Explicit white background: PDF pages are transparent by default and some
  // dark-mode viewers render them black, which would hide black text on a
  // legal document.
  const addPage = () => {
    const p = doc.addPage([PAGE_W, PAGE_H]);
    p.drawRectangle({
      x: 0,
      y: 0,
      width: PAGE_W,
      height: PAGE_H,
      color: rgb(1, 1, 1),
    });
    return p;
  };
  let page = addPage();
  const { width, height } = page.getSize();

  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);
  const regularFont = await doc.embedFont(StandardFonts.Helvetica);

  const margin = 60;
  let y = height - margin;

  // Gym name
  if (opts.gymName) {
    page.drawText(opts.gymName, {
      x: margin,
      y,
      size: 20,
      font: boldFont,
      color: rgb(0, 0, 0),
    });
    y -= 28;
  }

  // Waiver type
  page.drawText(opts.waiverType, {
    x: margin,
    y,
    size: 14,
    font: regularFont,
    color: rgb(0.3, 0.3, 0.3),
  });
  y -= 36;

  // Divider line
  page.drawLine({
    start: { x: margin, y },
    end: { x: width - margin, y },
    thickness: 1,
    color: rgb(0.8, 0.8, 0.8),
  });
  y -= 24;

  // Waiver body — preserve the exact snapshot text shown at signing time.
  const body = pdfSafe(opts.waiverBody?.trim() ?? "");
  const maxWidth = width - margin * 2;
  const bodyLines: string[] = [];
  if (body) {
    for (const paragraph of body.split(/\r?\n/)) {
      const words = paragraph.split(/\s+/).filter(Boolean);
      if (words.length === 0) {
        bodyLines.push("");
        continue;
      }
      let line = "";
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (regularFont.widthOfTextAtSize(candidate, 9.5) <= maxWidth) {
          line = candidate;
        } else {
          if (line) bodyLines.push(line);
          line = word;
        }
      }
      if (line) bodyLines.push(line);
    }
  }

  for (const line of bodyLines) {
    if (y < 190) {
      page = addPage();
      y = height - margin;
    }
    if (line) {
      page.drawText(line, {
        x: margin,
        y,
        size: 9.5,
        font: regularFont,
        color: rgb(0.15, 0.15, 0.15),
      });
    }
    y -= 14;
  }
  y -= 16;

  if (y < 210) {
    page = addPage();
    y = height - margin;
  }

  // Signed by
  page.drawText("Signed by", {
    x: margin,
    y,
    size: 10,
    font: regularFont,
    color: rgb(0.5, 0.5, 0.5),
  });
  y -= 18;
  page.drawText(opts.signerName, {
    x: margin,
    y,
    size: 14,
    font: boldFont,
    color: rgb(0, 0, 0),
  });
  y -= 28;

  // Date signed
  const formattedDate = new Date(opts.signedAt).toLocaleString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
    timeZoneName: "short",
  });
  page.drawText("Date signed", {
    x: margin,
    y,
    size: 10,
    font: regularFont,
    color: rgb(0.5, 0.5, 0.5),
  });
  y -= 18;
  page.drawText(formattedDate, {
    x: margin,
    y,
    size: 12,
    font: regularFont,
    color: rgb(0, 0, 0),
  });
  y -= 40;

  // Signature label
  page.drawText("Signature", {
    x: margin,
    y,
    size: 10,
    font: regularFont,
    color: rgb(0.5, 0.5, 0.5),
  });
  y -= 12;

  if (opts.signatureDataUrl) {
    // Embed drawn signature image when one was captured.
    const base64 = opts.signatureDataUrl.split(",")[1];
    const sigBytes = Buffer.from(base64, "base64");
    const sigImage = opts.signatureDataUrl.startsWith("data:image/png")
      ? await doc.embedPng(sigBytes)
      : await doc.embedJpg(sigBytes);

    const maxW = width - margin * 2;
    const maxH = 130;
    const dims = sigImage.scaleToFit(maxW, maxH);
    const imgY = y - dims.height;

    page.drawRectangle({
      x: margin - 2,
      y: imgY - 2,
      width: dims.width + 4,
      height: dims.height + 4,
      borderColor: rgb(0.8, 0.8, 0.8),
      borderWidth: 1,
    });

    page.drawImage(sigImage, {
      x: margin,
      y: imgY,
      width: dims.width,
      height: dims.height,
    });
    y = imgY - 14;
  } else {
    // Typed legal name is a valid electronic signature path.
    page.drawRectangle({
      x: margin - 2,
      y: y - 54,
      width: width - margin * 2 + 4,
      height: 54,
      borderColor: rgb(0.8, 0.8, 0.8),
      borderWidth: 1,
    });
    page.drawText(`/s/ ${pdfSafe(opts.signerName)}`, {
      x: margin + 8,
      y: y - 35,
      size: 18,
      font: boldFont,
      color: rgb(0, 0, 0),
    });
    y -= 66;
  }

  // ── Signing evidence (audit trail) ───────────────────────────────────────
  // Rendered directly beneath the signature block so anyone reading the
  // document sees who signed, for whom, when, from where, and the unique
  // record reference — the details that matter in a dispute.
  const evidence = opts.evidence ?? {};
  const evidenceRows: [string, string][] = [];
  if (evidence.studentName && evidence.studentName !== opts.signerName) {
    evidenceRows.push(["Student covered by this waiver", pdfSafe(evidence.studentName)]);
  }
  if (evidence.ipAddress) {
    evidenceRows.push(["Signed from IP address", pdfSafe(evidence.ipAddress)]);
  }
  if (evidence.userAgent) {
    evidenceRows.push(["Browser / device", pdfSafe(truncateMiddle(evidence.userAgent, 90))]);
  }
  if (evidence.waiverId) {
    evidenceRows.push(["Waiver record reference", evidence.waiverId]);
  }

  if (evidenceRows.length > 0) {
    if (y < 190) {
      page = addPage();
      y = height - margin;
    }
    y -= 26;
    page.drawLine({
      start: { x: margin, y },
      end: { x: width - margin, y },
      thickness: 0.5,
      color: rgb(0.85, 0.85, 0.85),
    });
    y -= 18;
    page.drawText("SIGNING EVIDENCE", {
      x: margin,
      y,
      size: 8,
      font: boldFont,
      color: rgb(0.5, 0.5, 0.5),
    });
    y -= 16;
    for (const [label, value] of evidenceRows) {
      if (y < 80) {
        page = addPage();
        y = height - margin;
      }
      page.drawText(label, {
        x: margin,
        y,
        size: 8,
        font: regularFont,
        color: rgb(0.55, 0.55, 0.55),
      });
      page.drawText(value, {
        x: margin + 170,
        y,
        size: 8.5,
        font: regularFont,
        color: rgb(0.2, 0.2, 0.2),
      });
      y -= 14;
    }
  }

  // "Electronically signed via MatFlow"
  page.drawText("Electronically signed via MatFlow", {
    x: margin,
    y: 54,
    size: 9,
    font: regularFont,
    color: rgb(0.45, 0.45, 0.45),
  });

  // Footer
  page.drawText(
    "This document was electronically signed and is legally binding.",
    {
      x: margin,
      y: 36,
      size: 9,
      font: regularFont,
      color: rgb(0.6, 0.6, 0.6),
    },
  );

  return doc.save();
}
