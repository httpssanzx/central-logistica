import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 48;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

const BRAND = rgb(0.31, 0.275, 0.898);
const SLATE_900 = rgb(0.12, 0.16, 0.22);
const SLATE_600 = rgb(0.36, 0.4, 0.47);
const SLATE_300 = rgb(0.82, 0.85, 0.88);
const SLATE_100 = rgb(0.96, 0.97, 0.98);

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    if (paragraph.trim() === "") {
      lines.push("");
      continue;
    }
    const words = paragraph.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        if (font.widthOfTextAtSize(word, size) > maxWidth) {
          let chunk = "";
          for (const char of word) {
            if (font.widthOfTextAtSize(chunk + char, size) > maxWidth) {
              lines.push(chunk);
              chunk = char;
            } else {
              chunk += char;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

interface PdfContext {
  doc: PDFDocument;
  page: PDFPage;
  y: number;
  regular: PDFFont;
  bold: PDFFont;
  pageNumber: number;
}

function addPage(ctx: PdfContext): void {
  ctx.page = ctx.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  ctx.pageNumber++;
  ctx.y = PAGE_HEIGHT - MARGIN;
}

function ensureSpace(ctx: PdfContext, height: number): void {
  if (ctx.y - height < MARGIN + 24) addPage(ctx);
}

function drawHeader(ctx: PdfContext, title: string, subtitle: string): void {
  ctx.page.drawText("CENTRAL LOGÍSTICA", {
    x: MARGIN,
    y: PAGE_HEIGHT - MARGIN,
    size: 8,
    font: ctx.bold,
    color: BRAND,
  });
  ctx.y = PAGE_HEIGHT - MARGIN - 24;
  ctx.page.drawText(title, {
    x: MARGIN,
    y: ctx.y,
    size: 17,
    font: ctx.bold,
    color: SLATE_900,
  });
  ctx.y -= 18;
  ctx.page.drawText(subtitle, {
    x: MARGIN,
    y: ctx.y,
    size: 9,
    font: ctx.regular,
    color: SLATE_600,
  });
  ctx.y -= 14;
  ctx.page.drawLine({
    start: { x: MARGIN, y: ctx.y },
    end: { x: PAGE_WIDTH - MARGIN, y: ctx.y },
    thickness: 1,
    color: SLATE_300,
  });
  ctx.y -= 22;
}

export async function generateMessagesPdf(options: {
  title: string;
  subtitle: string;
  blocks: string[];
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ctx: PdfContext = {
    doc,
    page: doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]),
    y: PAGE_HEIGHT - MARGIN,
    regular,
    bold,
    pageNumber: 1,
  };

  drawHeader(ctx, options.title, options.subtitle);

  for (const [index, block] of options.blocks.entries()) {
    const lines = wrapText(block, regular, 10, CONTENT_WIDTH - 24);
    const blockHeight = lines.length * 14 + 20 + (index > 0 ? 10 : 0);

    ensureSpace(ctx, blockHeight);

    ctx.page.drawRectangle({
      x: MARGIN,
      y: ctx.y - lines.length * 14 - 12,
      width: CONTENT_WIDTH,
      height: lines.length * 14 + 12,
      color: SLATE_100,
    });
    ctx.page.drawRectangle({
      x: MARGIN,
      y: ctx.y - lines.length * 14 - 12,
      width: 3,
      height: lines.length * 14 + 12,
      color: BRAND,
    });

    let lineY = ctx.y - 12;
    for (const line of lines) {
      ctx.page.drawText(line, {
        x: MARGIN + 14,
        y: lineY,
        size: 10,
        font: regular,
        color: SLATE_900,
      });
      lineY -= 14;
    }
    ctx.y = lineY - 14;
  }

  if (options.blocks.length === 0) {
    ctx.page.drawText("Nenhum registro para gerar neste filtro.", {
      x: MARGIN,
      y: ctx.y,
      size: 10,
      font: regular,
      color: SLATE_600,
    });
  }

  const pages = doc.getPages();
  pages.forEach((page, index) => {
    page.drawText(`Página ${index + 1} de ${pages.length}`, {
      x: PAGE_WIDTH - MARGIN - 80,
      y: MARGIN - 18,
      size: 8,
      font: regular,
      color: SLATE_600,
    });
    page.drawText("Gerado automaticamente pelo sistema", {
      x: MARGIN,
      y: MARGIN - 18,
      size: 8,
      font: regular,
      color: SLATE_600,
    });
  });

  return doc.save();
}

export interface PdfSection {
  heading: string;
  lines: string[];
}

export async function generateReportPdf(options: {
  title: string;
  subtitle: string;
  sections: PdfSection[];
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ctx: PdfContext = {
    doc,
    page: doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]),
    y: PAGE_HEIGHT - MARGIN,
    regular,
    bold,
    pageNumber: 1,
  };

  drawHeader(ctx, options.title, options.subtitle);

  for (const section of options.sections) {
    ensureSpace(ctx, 40);
    ctx.page.drawText(section.heading, {
      x: MARGIN,
      y: ctx.y,
      size: 11,
      font: bold,
      color: BRAND,
    });
    ctx.y -= 18;

    for (const line of section.lines) {
      const wrapped = wrapText(line, regular, 9.5, CONTENT_WIDTH - 8);
      ensureSpace(ctx, wrapped.length * 13 + 4);
      for (const part of wrapped) {
        ctx.page.drawText(part, {
          x: MARGIN,
          y: ctx.y,
          size: 9.5,
          font: regular,
          color: SLATE_900,
        });
        ctx.y -= 13;
      }
    }
    ctx.y -= 12;
  }

  const pages = doc.getPages();
  pages.forEach((page, index) => {
    page.drawText(`Página ${index + 1} de ${pages.length}`, {
      x: PAGE_WIDTH - MARGIN - 80,
      y: MARGIN - 18,
      size: 8,
      font: regular,
      color: SLATE_600,
    });
  });

  return doc.save();
}
