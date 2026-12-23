import { Injectable } from '@nestjs/common';
import * as zlib from 'zlib';
import { parseQuotationTermsSections } from '@construction/shared';

function escapeHtml(str: string | null | undefined): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pdfSafeText(str: string | null | undefined): string {
  if (!str) return '';
  return String(str)
    .replace(/[\r\n]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .trim();
}

function wrapPdfLines(text: string | null | undefined, maxChars: number): string[] {
  const clean = String(strOrEmpty(text))
    .replace(/\r/g, '')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .trim();
  if (!clean) return [];
  const paragraphs = clean.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let cur = '';
    for (const w of words) {
      if (!cur) {
        cur = w;
      } else if (cur.length + 1 + w.length <= maxChars) {
        cur += ' ' + w;
      } else {
        lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
  }
  return lines;
}

function strOrEmpty(v: any): string {
  return v === null || v === undefined ? '' : String(v);
}

function formatMoneyDisplay(val: any): string {
  const num = Number(val ?? 0);
  if (Number.isNaN(num)) return String(val ?? '0.00');
  return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function approxWidth(text: string, fontSize: number, bold = false): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === ' ') units += 0.28;
    else if ('ilI.,:;\'"!|'.includes(ch)) units += 0.28;
    else if ('fjrt()-/'.includes(ch)) units += 0.34;
    else if ('mwMW'.includes(ch)) units += 0.86;
    else if (ch >= 'A' && ch <= 'Z') units += 0.69;
    else if (ch >= '0' && ch <= '9') units += 0.56;
    else units += 0.52;
  }
  return units * fontSize * (bold ? 1.06 : 1.0);
}

interface PdfImageXObject {
  width: number;
  height: number;
  colorSpace: 'DeviceRGB' | 'DeviceGray';
  filter: 'DCTDecode' | 'FlateDecode';
  data: Buffer;
  smaskData?: Buffer;
}

function parseJpegDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i < buf.length - 1) {
    if (buf[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = buf[i + 1];
    i += 2;
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (i + 1 >= buf.length) break;
    const segLen = buf.readUInt16BE(i);
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      if (i + 7 <= buf.length) {
        const height = buf.readUInt16BE(i + 3);
        const width = buf.readUInt16BE(i + 5);
        return { width, height };
      }
    }
    i += segLen;
  }
  return null;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngToPdfImage(buf: Buffer): PdfImageXObject | null {
  const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;

  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 2;
  let interlace = 0;
  const idatChunks: Buffer[] = [];
  let palette: Buffer | null = null;

  let offset = 8;
  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > buf.length) break;

    if (type === 'IHDR' && length >= 13) {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf[dataStart + 8];
      colorType = buf[dataStart + 9];
      interlace = buf[dataStart + 12];
    } else if (type === 'PLTE') {
      palette = buf.subarray(dataStart, dataEnd);
    } else if (type === 'IDAT') {
      idatChunks.push(buf.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4; // skip CRC
  }

  if (!width || !height || bitDepth !== 8 || interlace !== 0 || idatChunks.length === 0) {
    return null;
  }

  let bpp = 3;
  if (colorType === 0) bpp = 1; // Grayscale
  else if (colorType === 2) bpp = 3; // RGB
  else if (colorType === 3) bpp = 1; // Indexed
  else if (colorType === 4) bpp = 2; // Grayscale + Alpha
  else if (colorType === 6) bpp = 4; // RGBA
  else return null;

  let inflated: Buffer;
  try {
    inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  } catch {
    return null;
  }

  const stride = width * bpp;
  if (inflated.length < height * (stride + 1)) return null;

  const raw = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = inflated[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    const outStart = y * stride;
    for (let x = 0; x < stride; x++) {
      const byte = inflated[rowStart + x];
      const a = x >= bpp ? raw[outStart + x - bpp] : 0;
      const b = y > 0 ? raw[outStart - stride + x] : 0;
      const c = x >= bpp && y > 0 ? raw[outStart - stride + x - bpp] : 0;
      let val = byte;
      if (filter === 1) val = (byte + a) & 0xff;
      else if (filter === 2) val = (byte + b) & 0xff;
      else if (filter === 3) val = (byte + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (byte + paethPredictor(a, b, c)) & 0xff;
      raw[outStart + x] = val;
    }
  }

  if (colorType === 2) {
    return {
      width,
      height,
      colorSpace: 'DeviceRGB',
      filter: 'FlateDecode',
      data: zlib.deflateSync(raw),
    };
  }
  if (colorType === 0) {
    return {
      width,
      height,
      colorSpace: 'DeviceGray',
      filter: 'FlateDecode',
      data: zlib.deflateSync(raw),
    };
  }
  if (colorType === 3 && palette) {
    const rgb = Buffer.alloc(width * height * 3);
    for (let p = 0; p < width * height; p++) {
      const idx = raw[p] * 3;
      rgb[p * 3] = palette[idx] ?? 0;
      rgb[p * 3 + 1] = palette[idx + 1] ?? 0;
      rgb[p * 3 + 2] = palette[idx + 2] ?? 0;
    }
    return {
      width,
      height,
      colorSpace: 'DeviceRGB',
      filter: 'FlateDecode',
      data: zlib.deflateSync(rgb),
    };
  }
  if (colorType === 6) {
    const rgb = Buffer.alloc(width * height * 3);
    const alpha = Buffer.alloc(width * height);
    for (let p = 0; p < width * height; p++) {
      rgb[p * 3] = raw[p * 4];
      rgb[p * 3 + 1] = raw[p * 4 + 1];
      rgb[p * 3 + 2] = raw[p * 4 + 2];
      alpha[p] = raw[p * 4 + 3];
    }
    return {
      width,
      height,
      colorSpace: 'DeviceRGB',
      filter: 'FlateDecode',
      data: zlib.deflateSync(rgb),
      smaskData: zlib.deflateSync(alpha),
    };
  }
  if (colorType === 4) {
    const gray = Buffer.alloc(width * height);
    const alpha = Buffer.alloc(width * height);
    for (let p = 0; p < width * height; p++) {
      gray[p] = raw[p * 2];
      alpha[p] = raw[p * 2 + 1];
    }
    return {
      width,
      height,
      colorSpace: 'DeviceGray',
      filter: 'FlateDecode',
      data: zlib.deflateSync(gray),
      smaskData: zlib.deflateSync(alpha),
    };
  }
  return null;
}

function decodePdfImage(
  img?: { buffer: Buffer; mimeType: string } | null,
): PdfImageXObject | null {
  if (!img || !img.buffer || img.buffer.length === 0) return null;
  if (img.mimeType === 'image/jpeg' || (img.buffer[0] === 0xff && img.buffer[1] === 0xd8)) {
    const dims = parseJpegDimensions(img.buffer);
    if (!dims) return null;
    return {
      width: dims.width,
      height: dims.height,
      colorSpace: 'DeviceRGB',
      filter: 'DCTDecode',
      data: img.buffer,
    };
  }
  if (img.mimeType === 'image/png' || img.buffer[0] === 0x89) {
    return decodePngToPdfImage(img.buffer);
  }
  return null;
}

function buildMultiPagePdf(pageStreams: string[], sigImage?: PdfImageXObject | null): Buffer {
  // Objects:
  // 1: Catalog
  // 2: Pages
  // 3: Font F1 (Helvetica)
  // 4: Font F2 (Helvetica-Bold)
  // 5..: Pairs of (Page obj, Content stream obj), followed optionally by Image XObject (+ SMask)
  const objects: Buffer[] = [];
  const pageObjIds: number[] = [];

  for (let i = 0; i < pageStreams.length; i++) {
    pageObjIds.push(5 + i * 2);
  }

  const imgObjId = sigImage ? 5 + pageStreams.length * 2 : null;
  const smaskObjId = sigImage?.smaskData && imgObjId ? imgObjId + 1 : null;
  const xObjRes = imgObjId ? ` /XObject << /Im1 ${imgObjId} 0 R >>` : '';

  objects.push(Buffer.from('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n', 'utf8'));
  objects.push(
    Buffer.from(
      `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>\nendobj\n`,
      'utf8',
    ),
  );
  objects.push(
    Buffer.from('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n', 'utf8'),
  );
  objects.push(
    Buffer.from(
      '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
      'utf8',
    ),
  );

  for (let i = 0; i < pageStreams.length; i++) {
    const pageId = 5 + i * 2;
    const contentId = pageId + 1;
    const streamBuf = Buffer.from(pageStreams[i], 'utf8');
    objects.push(
      Buffer.from(
        `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contentId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xObjRes} >> >>\nendobj\n`,
        'utf8',
      ),
    );
    objects.push(
      Buffer.concat([
        Buffer.from(`${contentId} 0 obj\n<< /Length ${streamBuf.length} >>\nstream\n`, 'utf8'),
        streamBuf,
        Buffer.from('\nendstream\nendobj\n', 'utf8'),
      ]),
    );
  }

  if (sigImage && imgObjId) {
    const smaskRef = smaskObjId ? ` /SMask ${smaskObjId} 0 R` : '';
    objects.push(
      Buffer.concat([
        Buffer.from(
          `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${sigImage.width} /Height ${sigImage.height} /ColorSpace /${sigImage.colorSpace} /BitsPerComponent 8 /Filter /${sigImage.filter}${smaskRef} /Length ${sigImage.data.length} >>\nstream\n`,
          'utf8',
        ),
        sigImage.data,
        Buffer.from('\nendstream\nendobj\n', 'utf8'),
      ]),
    );
    if (sigImage.smaskData && smaskObjId) {
      objects.push(
        Buffer.concat([
          Buffer.from(
            `${smaskObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${sigImage.width} /Height ${sigImage.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${sigImage.smaskData.length} >>\nstream\n`,
            'utf8',
          ),
          sigImage.smaskData,
          Buffer.from('\nendstream\nendobj\n', 'utf8'),
        ]),
      );
    }
  }

  const header = Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary');
  const offsets: number[] = [0];
  let cursor = header.length;
  for (const obj of objects) {
    offsets.push(cursor);
    cursor += obj.length;
  }

  const xrefStart = cursor;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n`, '0000000000 65535 f \n'];
  for (let i = 1; i < offsets.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.concat([header, ...objects, Buffer.from(xrefLines.join('') + trailer, 'utf8')]);
}

function buildPurchaseOrderPdfBuffer(params: {
  company: any;
  project?: any;
  po: any;
  signatureImage?: { buffer: Buffer; mimeType: string } | null;
}): Buffer {
  const { company, project, po, signatureImage } = params;
  const decodedSig = decodePdfImage(signatureImage);
  const pageW = 595;
  const margin = 40;
  const contentW = pageW - margin * 2; // 515
  const pages: string[][] = [[]];
  let ops = pages[0];

  const drawText = (
    x: number,
    y: number,
    text: string,
    size = 9.5,
    bold = false,
    rgb: [number, number, number] = [0.1, 0.12, 0.17],
  ) => {
    const safe = pdfSafeText(text);
    if (!safe) return;
    ops.push(
      `${rgb[0]} ${rgb[1]} ${rgb[2]} rg BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${safe}) Tj ET`,
    );
  };

  const drawTextRight = (
    rightX: number,
    y: number,
    text: string,
    size = 9.5,
    bold = false,
    rgb: [number, number, number] = [0.1, 0.12, 0.17],
  ) => {
    const safe = pdfSafeText(text);
    if (!safe) return;
    const x = Math.max(margin, rightX - approxWidth(safe, size, bold));
    ops.push(
      `${rgb[0]} ${rgb[1]} ${rgb[2]} rg BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${safe}) Tj ET`,
    );
  };

  const drawRect = (
    x: number,
    y: number,
    w: number,
    h: number,
    fillRgb?: [number, number, number],
    strokeRgb?: [number, number, number],
    lineW = 0.5,
  ) => {
    if (fillRgb && strokeRgb) {
      ops.push(
        `${lineW} w ${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg ${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re B`,
      );
    } else if (fillRgb) {
      ops.push(
        `${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`,
      );
    } else if (strokeRgb) {
      ops.push(
        `${lineW} w ${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re S`,
      );
    }
  };

  const drawLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    rgb: [number, number, number] = [0.85, 0.88, 0.92],
    lineW = 0.6,
  ) => {
    ops.push(
      `${lineW} w ${rgb[0]} ${rgb[1]} ${rgb[2]} RG ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`,
    );
  };

  const BLUE: [number, number, number] = [0.12, 0.37, 0.75];
  const DARK: [number, number, number] = [0.1, 0.12, 0.17];
  const MUTED: [number, number, number] = [0.42, 0.46, 0.53];
  const LIGHT_BG: [number, number, number] = [0.96, 0.97, 0.99];
  const SOFT_BLUE: [number, number, number] = [0.91, 0.94, 0.99];
  const BORDER: [number, number, number] = [0.84, 0.87, 0.91];
  const WHITE: [number, number, number] = [1, 1, 1];

  // --- HEADER ---
  let y = 802;
  const compNameLines = wrapPdfLines(company?.name || 'Company Name', 32).slice(0, 2);
  drawTextRight(pageW - margin, y, 'PURCHASE ORDER', 17, true, BLUE);
  drawTextRight(pageW - margin, y - 16, `${po.number || ''}`, 10.5, true, DARK);
  drawTextRight(pageW - margin, y - 29, `Status: ${po.status || 'DRAFT'}`, 8.5, true, BLUE);

  for (const ln of compNameLines) {
    drawText(margin, y, ln, 12.5, true, DARK);
    y -= 15;
  }

  const regLine = [
    company?.registrationNo ? `Reg. No: ${company.registrationNo}` : '',
    company?.tin ? `TIN: ${company.tin}` : '',
    company?.sstNo ? `SST: ${company.sstNo}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (regLine) {
    drawText(margin, y, regLine, 8.5, false, MUTED);
    y -= 12;
  }
  const compAddrLines = wrapPdfLines(company?.address, 54).slice(0, 3);
  for (const ln of compAddrLines) {
    drawText(margin, y, ln, 8.5, false, MUTED);
    y -= 11;
  }
  const compContact = [company?.phone ? `Tel: ${company.phone}` : '', company?.email || '']
    .filter(Boolean)
    .join('  |  ');
  if (compContact) {
    drawText(margin, y, compContact, 8.5, false, MUTED);
    y -= 11;
  }

  y = Math.min(y - 2, 744);
  drawLine(margin, y, pageW - margin, y, BLUE, 1.8);
  y -= 14;

  // --- VENDOR & ORDER DETAILS BOXES ---
  const leftBoxW = 265;
  const rightBoxW = contentW - leftBoxW - 12;
  const rightBoxX = margin + leftBoxW + 12;

  const vendorAddrLines = wrapPdfLines(po.vendorAddress, 42).slice(0, 3);
  const deliveryAddrLines = wrapPdfLines(po.deliveryAddress, 42).slice(0, 2);
  const projectText = project ? `${project.code} ${project.name}` : 'Company Overhead';
  const projectLines = wrapPdfLines(projectText, 25);

  const leftNeedH =
    38 +
    (po.vendorContact ? 12 : 0) +
    vendorAddrLines.length * 11 +
    (deliveryAddrLines.length > 0 ? 16 + deliveryAddrLines.length * 11 : 0);
  const rightNeedH = 34 + 3 * 14 + Math.max(1, projectLines.length) * 11 + 8;
  const boxH = Math.max(88, leftNeedH, rightNeedH);

  drawRect(margin, y - boxH, leftBoxW, boxH, LIGHT_BG, BORDER, 0.6);
  drawRect(rightBoxX, y - boxH, rightBoxW, boxH, LIGHT_BG, BORDER, 0.6);

  let ly = y - 14;
  drawText(margin + 8, ly, 'VENDOR / SUBCONTRACTOR', 8, true, BLUE);
  ly -= 13;
  drawText(margin + 8, ly, po.vendorName || '-', 10, true, DARK);
  ly -= 12;
  if (po.vendorContact) {
    drawText(margin + 8, ly, `Attn: ${po.vendorContact}`, 8.5, false, DARK);
    ly -= 11;
  }
  for (const ln of vendorAddrLines) {
    drawText(margin + 8, ly, ln, 8.5, false, MUTED);
    ly -= 11;
  }
  if (deliveryAddrLines.length > 0) {
    ly -= 4;
    drawText(margin + 8, ly, 'DELIVER TO / SITE ADDRESS:', 7.5, true, BLUE);
    ly -= 10;
    for (const ln of deliveryAddrLines) {
      drawText(margin + 8, ly, ln, 8.5, false, DARK);
      ly -= 11;
    }
  }

  let ry = y - 14;
  const valX = rightBoxX + 86;
  drawText(rightBoxX + 8, ry, 'ORDER DETAILS', 8, true, BLUE);
  ry -= 15;
  const fixedMetaRows: [string, string][] = [
    ['Order Date:', po.orderDate || '-'],
    ['Expected Delivery:', po.expectedDeliveryDate || '-'],
    ['Category:', String(po.category || '-').replace(/_/g, ' ')],
  ];
  for (const [label, val] of fixedMetaRows) {
    drawText(rightBoxX + 8, ry, label, 8.5, false, MUTED);
    drawText(valX, ry, val, 8.5, true, DARK);
    ry -= 14;
  }
  drawText(rightBoxX + 8, ry, 'Project:', 8.5, false, MUTED);
  for (let pi = 0; pi < projectLines.length; pi++) {
    drawText(valX, ry - pi * 11, projectLines[pi], 8.5, true, DARK);
  }

  y -= boxH + 16;

  // --- ITEMS TABLE ---
  const colNo = margin; // w: 28
  const colDesc = margin + 28; // w: 222
  const colUnit = margin + 250; // w: 50
  const colQtyR = margin + 355; // right-aligned
  const colPriceR = margin + 435; // right-aligned
  const colAmtR = pageW - margin - 6; // right-aligned

  const drawTableHeader = () => {
    drawRect(margin, y - 20, contentW, 20, BLUE);
    drawText(colNo + 6, y - 13.5, 'No.', 8.5, true, WHITE);
    drawText(colDesc + 4, y - 13.5, 'Description / Scope of Work', 8.5, true, WHITE);
    drawText(colUnit + 4, y - 13.5, 'Unit', 8.5, true, WHITE);
    drawTextRight(colQtyR, y - 13.5, 'Qty', 8.5, true, WHITE);
    drawTextRight(colPriceR, y - 13.5, 'Unit Price', 8.5, true, WHITE);
    drawTextRight(colAmtR, y - 13.5, 'Amount (RM)', 8.5, true, WHITE);
    y -= 20;
  };

  drawTableHeader();

  const items = po.items || [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const descLines = wrapPdfLines(it.description, 42);
    const rowLines = Math.max(1, descLines.length);
    const rowH = Math.max(20, rowLines * 11 + 8);

    if (y - rowH < 140) {
      // New page
      const nextPage: string[] = [];
      pages.push(nextPage);
      ops = nextPage;
      y = 795;
      drawText(margin, y, `Purchase Order ${po.number || ''} (Continued)`, 9, true, MUTED);
      y -= 14;
      drawTableHeader();
    }

    if (i % 2 === 1) {
      drawRect(margin, y - rowH, contentW, rowH, LIGHT_BG);
    }
    drawLine(margin, y - rowH, pageW - margin, y - rowH, BORDER, 0.4);

    const textY = y - 13;
    drawText(colNo + 6, textY, String(i + 1), 8.5, false, DARK);
    for (let li = 0; li < descLines.length; li++) {
      drawText(colDesc + 4, textY - li * 11, descLines[li], 8.5, false, DARK);
    }
    drawText(colUnit + 4, textY, it.unit || '-', 8.5, false, MUTED);
    drawTextRight(colQtyR, textY, String(it.quantity ?? '1.000'), 8.5, false, DARK);
    drawTextRight(colPriceR, textY, formatMoneyDisplay(it.unitPrice), 8.5, false, DARK);
    drawTextRight(colAmtR, textY, formatMoneyDisplay(it.amount), 8.5, true, DARK);

    y -= rowH;
  }

  // Outer table border line at bottom
  drawLine(margin, y, pageW - margin, y, BLUE, 0.8);
  y -= 14;

  // --- TOTALS BOX ---
  if (y < 170) {
    const nextPage: string[] = [];
    pages.push(nextPage);
    ops = nextPage;
    y = 780;
  }

  const totW = 215;
  const totX = pageW - margin - totW;
  drawText(totX + 8, y, 'Subtotal', 9, false, MUTED);
  drawTextRight(pageW - margin - 6, y, `RM ${formatMoneyDisplay(po.subtotal)}`, 9, false, DARK);
  y -= 15;

  drawText(totX + 8, y, `Tax (${po.taxPercent || '0.00'}%)`, 9, false, MUTED);
  drawTextRight(pageW - margin - 6, y, `RM ${formatMoneyDisplay(po.taxAmount)}`, 9, false, DARK);
  y -= 22;

  drawRect(totX, y - 4, totW, 22, SOFT_BLUE, BLUE, 0.8);
  drawText(totX + 8, y + 3, 'TOTAL (MYR)', 10.5, true, BLUE);
  drawTextRight(pageW - margin - 6, y + 3, `RM ${formatMoneyDisplay(po.total)}`, 10.5, true, DARK);
  y -= 24;

  // --- NOTES / TERMS ---
  if (po.notes) {
    const noteLines = wrapPdfLines(po.notes, 92).slice(0, 6);
    if (noteLines.length > 0) {
      drawText(margin, y, 'NOTES / PAYMENT TERMS:', 8.5, true, BLUE);
      y -= 12;
      for (const ln of noteLines) {
        drawText(margin, y, ln, 8.5, false, DARK);
        y -= 11;
      }
      y -= 10;
    }
  }

  // --- SIGNATURE BLOCK ---
  const todayKl = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const sigY = Math.min(y - (decodedSig ? 60 : 24), 144);
  const sigW = (contentW - 36) / 2;

  if (decodedSig) {
    const maxW = 140;
    const maxH = 48;
    const scale = Math.min(maxW / decodedSig.width, maxH / decodedSig.height);
    const drawW = decodedSig.width * scale;
    const drawH = decodedSig.height * scale;
    ops.push(
      `q ${drawW.toFixed(1)} 0 0 ${drawH.toFixed(1)} ${margin.toFixed(1)} ${(sigY + 4).toFixed(1)} cm /Im1 Do Q`,
    );
  }

  drawLine(margin, sigY, margin + sigW, sigY, DARK, 0.6);

  let sigTextY = sigY - 12;
  drawText(margin, sigTextY, 'Authorized by', 8.5, true, DARK);
  sigTextY -= 11;
  const authCompanyLines = wrapPdfLines(company?.name || '', 38).slice(0, 2);
  for (const ln of authCompanyLines) {
    drawText(margin, sigTextY, ln, 8, true, DARK);
    sigTextY -= 10;
  }
  sigTextY -= 2;
  const sigName = company?.authorizedSignatoryName?.trim() || 'Tay Wei Kiat';
  const sigTitle = company?.authorizedSignatoryTitle?.trim() || 'Director';
  drawText(margin, sigTextY, `Name: ${sigName}`, 8.5, false, MUTED);
  sigTextY -= 12;
  drawText(margin, sigTextY, `Position: ${sigTitle}`, 8.5, false, MUTED);
  sigTextY -= 12;
  drawText(margin, sigTextY, `Date & Company Stamp: ${todayKl}`, 8.5, false, MUTED);

  // Page numbers
  for (let p = 0; p < pages.length; p++) {
    const pOps = pages[p];
    const foot = `Page ${p + 1} of ${pages.length}  |  ${pdfSafeText(po.number || '')}`;
    pOps.push(`0.5 0.54 0.6 rg BT /F1 8 Tf ${margin} 24 Td (${foot}) Tj ET`);
  }

  return buildMultiPagePdf(
    pages.map((p) => p.join('\n')),
    decodedSig,
  );
}

function buildMinimalPdfBuffer(title: string, htmlContent: string): Buffer {
  const cleanText = htmlContent
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4000)
    .replace(/[()\\]/g, '');

  const streamContent = `BT /F1 10 Tf 36 750 Td (${title.replace(/[()\\]/g, '')}) Tj 0 -16 Td (${cleanText}) Tj ET`;
  const pdf = [
    '%PDF-1.4',
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${Buffer.byteLength(streamContent, 'utf8')} >> stream\n${streamContent}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    `% HTML_SNAPSHOT: ${Buffer.from(htmlContent, 'utf8').toString('base64')}`,
    'xref',
    '0 6',
    '0000000000 65535 f ',
    'trailer << /Size 6 /Root 1 0 R >>',
    'startxref',
    '0',
    '%%EOF',
  ].join('\n');

  return Buffer.from(pdf, 'utf8');
}

@Injectable()
export class PdfService {
  renderQuotationHtml(data: {
    company: any;
    client: any;
    project?: any;
    quotation: any;
    watermark?: string;
  }): string {
    const { company, client, project, quotation, watermark } = data;
    const revLabel = escapeHtml(
      quotation.displayNumber ||
        (quotation.revisionNo > 0
          ? `${quotation.number}-R${quotation.revisionNo}`
          : `${quotation.number}-R0`),
    );

    const sectionRows = (quotation.sections || [])
      .map((sec: any, sIdx: number) => {
        const secLetter = String.fromCharCode(65 + (sIdx % 26));
        const itemsHtml = (sec.items || [])
          .map(
            (item: any, iIdx: number) => `
          <tr>
            <td>${secLetter}${iIdx + 1}</td>
            <td>${escapeHtml(item.description)}</td>
            <td>${escapeHtml(item.unit || '')}</td>
            <td class="num">${escapeHtml(item.quantity)}</td>
            <td class="num">${escapeHtml(item.rate)}</td>
            <td class="num">${escapeHtml(item.amount)}</td>
          </tr>`,
          )
          .join('');
        return `
          <tr class="sec">
            <td>${secLetter}</td>
            <td colspan="4">${escapeHtml(sec.title)}</td>
            <td class="num">${escapeHtml(sec.subtotal || '')}</td>
          </tr>
          ${itemsHtml}
        `;
      })
      .join('');

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Quotation ${revLabel}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font: 10.5pt/1.4 "Segoe UI", Arial, sans-serif; color: #1a1f2b; margin: 0; }
  .page { padding: 14mm; position: relative; }
  .watermark { position: fixed; top: 45%; left: 20%; font-size: 72pt; color: rgba(200,0,0,0.12); transform: rotate(-30deg); pointer-events: none; font-weight: 700; }
  .head { display: flex; justify-content: space-between; border-bottom: 2px solid #1f5fbf; padding-bottom: 5mm; }
  .meta { display: flex; justify-content: space-between; margin: 6mm 0; }
  table.items { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  table.items th { background: #1f5fbf; color: #fff; text-align: left; padding: 2mm; }
  table.items td { padding: 1.8mm 2mm; border-bottom: .2mm solid #dfe3ea; }
  table.items tr.sec td { background: #eef1f6; font-weight: 600; }
  .num { text-align: right; }
  .sum { margin-left: auto; width: 82mm; margin-top: 4mm; border-collapse: collapse; }
  .sum tr.grand td { font-weight: 700; font-size: 12pt; border-top: .5mm solid #1a1f2b; background: #e8f0fc; }
  .bottom-sec { margin-top: 5mm; page-break-inside: avoid; }
  .bottom-sec h3 { margin: 0 0 2mm 0; font-size: 10.5pt; font-weight: 700; text-decoration: underline; }
  .bottom-sec .body { margin: 0; white-space: pre-wrap; line-height: 1.45; }
  .sign { display: flex; justify-content: space-between; gap: 14mm; margin-top: 16mm; }
  .sign div { flex: 1; border-top: .3mm solid #1a1f2b; padding-top: 1.5mm; }
</style>
</head>
<body>
<div class="page">
  ${watermark ? `<div class="watermark">${escapeHtml(watermark)}</div>` : ''}
  <div class="head">
    <div class="co">
      <b>${escapeHtml(company?.name || '')}</b><br>
      Reg. No. ${escapeHtml(company?.registrationNo || '-')} &middot; TIN ${escapeHtml(company?.tin || '-')}<br>
      ${escapeHtml(company?.address || '')}<br>
      Tel ${escapeHtml(company?.phone || '')} &middot; ${escapeHtml(company?.email || '')}
    </div>
    <div class="title">
      <h1>QUOTATION</h1>
      <div><b>${revLabel}</b></div>
    </div>
  </div>
  <div class="meta">
    <div>
      <h3>To</h3>
      <b>${escapeHtml(client?.name || '')}</b><br>
      ${escapeHtml(client?.address || '')}<br>
      Attn: ${escapeHtml(client?.contactName || '-')} &middot; ${escapeHtml(client?.phone || '')}
    </div>
    <table>
      <tr><td>Date</td><td>${escapeHtml(quotation.issueDate)}</td></tr>
      <tr><td>Valid until</td><td>${escapeHtml(quotation.validUntil || '-')}</td></tr>
    </table>
  </div>
  <p><b>Title:</b> ${escapeHtml(quotation.title)}</p>
  ${project ? `<p><b>Project:</b> ${escapeHtml(project.code)} ${escapeHtml(project.name)}</p>` : ''}
  <table class="items">
    <tr><th>No.</th><th>Description</th><th>Unit</th><th class="num">Qty</th><th class="num">Rate (RM)</th><th class="num">Amount (RM)</th></tr>
    ${sectionRows}
  </table>
  <table class="sum">
    <tr><td>Subtotal</td><td class="num">${escapeHtml(quotation.subtotal)}</td></tr>
    <tr><td>Discount</td><td class="num">${escapeHtml(quotation.discountAmount)}</td></tr>
    <tr><td>Tax</td><td class="num">${escapeHtml(quotation.taxAmount)}</td></tr>
    <tr class="grand"><td>Total (RM)</td><td class="num">${escapeHtml(quotation.total)}</td></tr>
  </table>
  ${parseQuotationTermsSections(quotation.terms)
    .map(
      (sec) => `
  <div class="bottom-sec">
    <h3>${escapeHtml(sec.title)}</h3>
    <div class="body">${escapeHtml(sec.content)}</div>
  </div>`,
    )
    .join('')}
  <div class="sign">
    <div>For ${escapeHtml(company?.name || '')}<br><br><br>Name:<br>Date:</div>
    <div>Accepted by (client signature and company stamp)<br><br><br>Name:<br>Date:</div>
  </div>
</div>
</body>
</html>`;
  }

  renderInvoiceHtml(data: {
    company: any;
    client: any;
    project?: any;
    invoice: any;
    watermark?: string;
  }): string {
    const { company, client, project, invoice, watermark } = data;
    const invNo = escapeHtml(invoice.number || 'DRAFT');
    const docTitle =
      invoice.type === 'PROGRESS_CLAIM'
        ? 'TAX INVOICE / PROGRESS CLAIM'
        : invoice.type === 'RETENTION_RELEASE'
          ? 'TAX INVOICE / RETENTION RELEASE'
          : 'TAX INVOICE';

    let bodyTableHtml = '';
    let summaryTableHtml = '';

    if (invoice.type === 'PROGRESS_CLAIM') {
      // AC10: per item shows contract amount, previous claimed, this claim, cumulative, percent;
      // then gross to date, less retention, less previous certified, tax, amount due.
      const rows = (invoice.claimLines || [])
        .map(
          (cl: any, idx: number) => `
          <tr>
            <td>${idx + 1}</td>
            <td>${escapeHtml(cl.contractItem?.description || '')}</td>
            <td class="num">${escapeHtml(cl.contractItem?.amount || '0.00')}</td>
            <td class="num">${escapeHtml(cl.previousAmount)}</td>
            <td class="num">${escapeHtml(cl.thisClaimAmount)}</td>
            <td class="num">${escapeHtml(cl.cumulativeAmount)}</td>
            <td class="num">${escapeHtml(cl.cumulativePercent)}%</td>
          </tr>`,
        )
        .join('');

      bodyTableHtml = `
      <table class="items">
        <tr>
          <th>No.</th>
          <th>Description</th>
          <th class="num">Contract (RM)</th>
          <th class="num">Previous (RM)</th>
          <th class="num">This claim (RM)</th>
          <th class="num">To date (RM)</th>
          <th class="num">%</th>
        </tr>
        ${rows}
      </table>`;

      const netToDate = (
        Number(invoice.grossToDate || 0) - Number(invoice.retentionToDate || 0)
      ).toFixed(2);

      summaryTableHtml = `
      <table class="sum" style="width:100mm">
        <tr><td>Value of work done to date</td><td class="num">${escapeHtml(invoice.grossToDate)}</td></tr>
        <tr><td>Less retention</td><td class="num">(${escapeHtml(invoice.retentionToDate)})</td></tr>
        <tr class="line"><td>Net value to date</td><td class="num">${escapeHtml(netToDate)}</td></tr>
        <tr><td>Less previously certified</td><td class="num">(${escapeHtml(invoice.previousNetCertified)})</td></tr>
        <tr class="line"><td>Amount this claim</td><td class="num">${escapeHtml(invoice.subtotal)}</td></tr>
        <tr><td>SST (${escapeHtml(invoice.taxPercent || '0.00')}%)</td><td class="num">${escapeHtml(invoice.taxAmount)}</td></tr>
        <tr class="grand"><td>Amount due (RM)</td><td class="num">${escapeHtml(invoice.total)}</td></tr>
      </table>`;
    } else {
      const rows = (invoice.lines || [])
        .map(
          (l: any, idx: number) => `
          <tr>
            <td>${idx + 1}</td>
            <td>${escapeHtml(l.description)}</td>
            <td>${escapeHtml(l.unit || '')}</td>
            <td class="num">${escapeHtml(l.quantity)}</td>
            <td class="num">${escapeHtml(l.rate)}</td>
            <td class="num">${escapeHtml(l.amount)}</td>
          </tr>`,
        )
        .join('');

      bodyTableHtml = `
      <table class="items">
        <tr><th>No.</th><th>Description</th><th>Unit</th><th class="num">Qty</th><th class="num">Rate (RM)</th><th class="num">Amount (RM)</th></tr>
        ${rows}
      </table>`;

      summaryTableHtml = `
      <table class="sum">
        <tr><td>Subtotal</td><td class="num">${escapeHtml(invoice.subtotal)}</td></tr>
        <tr><td>Tax</td><td class="num">${escapeHtml(invoice.taxAmount)}</td></tr>
        <tr class="grand"><td>Amount due (RM)</td><td class="num">${escapeHtml(invoice.total)}</td></tr>
      </table>`;
    }

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${docTitle} ${invNo}</title>
</head>
<body>
<div class="page">
  ${watermark ? `<div class="watermark">${escapeHtml(watermark)}</div>` : ''}
  <div class="head">
    <div class="co">
      <b>${escapeHtml(invoice.supplier?.name || company?.name || '')}</b><br>
      Reg. No. ${escapeHtml(invoice.supplier?.registrationNo || company?.registrationNo || '-')} &middot;
      TIN ${escapeHtml(invoice.supplier?.tin || company?.tin || '-')}<br>
      ${escapeHtml(invoice.supplier?.address || company?.address || '')}
    </div>
    <div class="title">
      <h1>${docTitle}</h1>
      <div><b>${invNo}</b></div>
      ${invoice.referenceSummary ? `<div>Ref: <b>${escapeHtml(invoice.referenceSummary)}</b></div>` : ''}
    </div>
  </div>
  <div class="meta">
    <div>
      <h3>Bill to</h3>
      <b>${escapeHtml(invoice.buyer?.name || client?.name || '')}</b><br>
      Reg. No. ${escapeHtml(invoice.buyer?.registrationNo || client?.registrationNo || '-')} &middot;
      TIN ${escapeHtml(invoice.buyer?.tin || client?.tin || '-')}<br>
      ${escapeHtml(invoice.buyer?.address || client?.address || '')}
    </div>
    <table>
      <tr><td>Date</td><td>${escapeHtml(invoice.issueDate || '-')}</td></tr>
      <tr><td>Due date</td><td>${escapeHtml(invoice.dueDate || '-')}</td></tr>
      <tr><td>Project Code</td><td>${escapeHtml(invoice.projectCodeRef || project?.code || '-')}</td></tr>
      <tr><td>Quote / PO Ref</td><td>${escapeHtml(invoice.quotePoRef || project?.contractQuoteRef || '-')}</td></tr>
      <tr><td>Claim / Report Ref</td><td>${escapeHtml(invoice.claimReportRef || '-')}</td></tr>
    </table>
  </div>
  ${bodyTableHtml}
  ${summaryTableHtml}
  <div class="block">
    <h3>Payment Details</h3>
    <p>${escapeHtml(company?.bankDetails || '')}</p>
  </div>
</div>
</body>
</html>`;
  }

  renderSiteReportHtml(data: {
    company: any;
    project: any;
    reports: any[];
    from: string;
    to: string;
  }): string {
    const { company, project, reports, from, to } = data;
    const reportBlocks = reports
      .map((r: any) => {
        const totalWorkers = (r.manpower || []).reduce(
          (acc: number, m: any) => acc + Number(m.headcount || 0),
          0,
        );
        const manpowerRows = (r.manpower || [])
          .map(
            (m: any) =>
              `<tr><td>${escapeHtml(m.trade)}</td><td class="num">${Number(m.headcount)}</td></tr>`,
          )
          .join('');
        const photosHtml = (r.photos || [])
          .map(
            (p: any) =>
              `<figure><div class="ph"></div><figcaption>${escapeHtml(p.caption || 'Site photo')}</figcaption></figure>`,
          )
          .join('');

        return `
        <div class="report-day">
          <h2>${escapeHtml(r.number || '')} &middot; Date: ${escapeHtml(r.reportDate)} &middot; Weather: ${escapeHtml(r.weather || '-')}</h2>
          <p>Reported by: ${escapeHtml(r.submittedBy?.name || '-')}</p>
          <div class="cols">
            <div>
              <h3>Work done</h3>
              <p>${escapeHtml(r.workDone)}</p>
              <h3>Issues and delays</h3>
              <p>${escapeHtml(r.issues || 'None')}</p>
              <h3>Plan for next working day</h3>
              <p>${escapeHtml(r.nextDayPlan || '-')}</p>
            </div>
            <div>
              <table class="items">
                <tr><th>Manpower</th><th class="num">No.</th></tr>
                ${manpowerRows}
                <tr class="tot"><td>Total</td><td class="num">${totalWorkers}</td></tr>
              </table>
            </div>
          </div>
          <div class="photos">${photosHtml}</div>
        </div>`;
      })
      .join('<hr/>');

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Site Report ${escapeHtml(project.code)}</title>
</head>
<body>
<div class="page">
  <div class="head">
    <div class="co">
      <b>${escapeHtml(company?.name || '')}</b><br>
      ${escapeHtml(company?.address || '')}
    </div>
    <div class="title">
      <h1>DAILY SITE REPORT</h1>
      <div><b>${escapeHtml(from)} to ${escapeHtml(to)}</b></div>
    </div>
  </div>
  <div class="meta">
    <div>
      <h3>Project</h3>
      <b>${escapeHtml(project.code)} ${escapeHtml(project.name)}</b><br>
      ${escapeHtml(project.siteAddress || '')}
    </div>
  </div>
  ${reportBlocks || '<p>No reports submitted for this period.</p>'}
</div>
</body>
</html>`;
  }

  renderDilapidationReportHtml(data: {
    company: any;
    project: any;
    report: any;
  }): string {
    const { company, project, report } = data;
    const itemRows = (report.items || [])
      .map(
        (it: any, idx: number) => `
      <tr>
        <td>${idx + 1}</td>
        <td><b>${escapeHtml(it.location)}</b>${it.element ? `<br><small>${escapeHtml(it.element)}</small>` : ''}</td>
        <td>${escapeHtml(String(it.condition || '').replace(/_/g, ' '))}</td>
        <td>${escapeHtml(it.description)}</td>
        <td>${it.photoFileId ? 'Photo attached' : '-'}</td>
      </tr>`,
      )
      .join('');

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Dilapidation Report ${escapeHtml(report.number)}</title>
</head>
<body>
<div class="page">
  <div class="head">
    <div class="co">
      <b>${escapeHtml(company?.name || '')}</b><br>
      Reg. No. ${escapeHtml(company?.registrationNo || '-')} &middot; TIN ${escapeHtml(company?.tin || '-')}<br>
      ${escapeHtml(company?.address || '')}
    </div>
    <div class="title">
      <h1>DILAPIDATION SURVEY REPORT</h1>
      <div><b>${escapeHtml(report.number)}</b> (${escapeHtml(report.status)})</div>
    </div>
  </div>
  <div class="meta">
    <div>
      <h3>Project &amp; Property</h3>
      <b>${escapeHtml(project?.code || '')} ${escapeHtml(project?.name || '')}</b><br>
      Property: ${escapeHtml(report.propertyAddress || project?.siteAddress || '-')}<br>
      Owner / Occupant: ${escapeHtml(report.ownerName || '-')} ${report.ownerContact ? `(${escapeHtml(report.ownerContact)})` : ''}
    </div>
    <table>
      <tr><td>Survey Date</td><td>${escapeHtml(report.surveyDate)}</td></tr>
      <tr><td>Surveyor</td><td>${escapeHtml(report.surveyor?.name || '-')}</td></tr>
    </table>
  </div>
  <p><b>Title:</b> ${escapeHtml(report.title)}</p>
  ${report.summary ? `<p><b>Summary:</b> ${escapeHtml(report.summary)}</p>` : ''}
  <table class="items">
    <tr><th>No.</th><th>Location / Element</th><th>Condition</th><th>Description / Observations</th><th>Photo</th></tr>
    ${itemRows}
  </table>
  <div class="sign">
    <div>Surveyed by (${escapeHtml(company?.name || '')})<br><br><br>Name:<br>Date:</div>
    <div>Acknowledged by (Property Owner / Representative)<br><br><br>Name / IC:<br>Date:</div>
  </div>
</div>
</body>
</html>`;
  }

  renderPurchaseOrderHtml(params: { company: any; project?: any; po: any }): string {
    const { company, project, po } = params;
    const itemRows = (po.items || [])
      .map(
        (it: any, idx: number) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(it.description)}</td>
        <td>${escapeHtml(it.unit || '-')}</td>
        <td style="text-align:right">${escapeHtml(it.quantity)}</td>
        <td style="text-align:right">${escapeHtml(it.unitPrice)}</td>
        <td style="text-align:right">${escapeHtml(it.amount)}</td>
      </tr>`,
      )
      .join('');

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Purchase Order ${escapeHtml(po.number)}</title>
</head>
<body>
<div class="page">
  <div class="head">
    <div class="co">
      <b>${escapeHtml(company?.name || '')}</b><br>
      Reg. No. ${escapeHtml(company?.registrationNo || '-')} &middot; TIN ${escapeHtml(company?.tin || '-')}<br>
      ${escapeHtml(company?.address || '')}
    </div>
    <div class="title">
      <h1>PURCHASE ORDER</h1>
      <div><b>${escapeHtml(po.number)}</b> (${escapeHtml(po.status)})</div>
    </div>
  </div>
  <div class="meta">
    <div>
      <h3>Vendor / Supplier</h3>
      <b>${escapeHtml(po.vendorName)}</b><br>
      ${po.vendorContact ? `Attn: ${escapeHtml(po.vendorContact)}<br>` : ''}
      ${po.vendorAddress ? `${escapeHtml(po.vendorAddress)}<br>` : ''}
      ${po.deliveryAddress ? `<br><b>Deliver To:</b> ${escapeHtml(po.deliveryAddress)}` : ''}
    </div>
    <table>
      <tr><td>Order Date</td><td>${escapeHtml(po.orderDate)}</td></tr>
      <tr><td>Expected Delivery</td><td>${escapeHtml(po.expectedDeliveryDate || '-')}</td></tr>
      <tr><td>Project</td><td>${escapeHtml(project ? `${project.code} ${project.name}` : 'Company Overhead')}</td></tr>
    </table>
  </div>
  <table class="items">
    <tr><th>No.</th><th>Description</th><th>Unit</th><th>Qty</th><th>Unit Price</th><th>Amount (MYR)</th></tr>
    ${itemRows}
  </table>
  <div class="totals">
    <table>
      <tr><td>Subtotal</td><td style="text-align:right">RM ${escapeHtml(po.subtotal)}</td></tr>
      <tr><td>Tax (${escapeHtml(po.taxPercent)}%)</td><td style="text-align:right">RM ${escapeHtml(po.taxAmount)}</td></tr>
      <tr><td><b>Total</b></td><td style="text-align:right"><b>RM ${escapeHtml(po.total)}</b></td></tr>
    </table>
  </div>
  ${po.notes ? `<p><b>Notes / Terms:</b> ${escapeHtml(po.notes)}</p>` : ''}
  <div class="sign">
    <div>Authorized by<br>${escapeHtml(company?.name || '')}<br><br><br>Name: Tay Wei Kiat<br>Position: Director<br>Date &amp; Company Stamp:</div>
  </div>
</div>
</body>
</html>`;
  }

  async renderPurchaseOrderPdf(params: {
    company: any;
    project?: any;
    po: any;
    signatureImage?: { buffer: Buffer; mimeType: string } | null;
  }): Promise<Buffer> {
    return buildPurchaseOrderPdfBuffer(params);
  }

  async renderHtmlToPdf(title: string, html: string): Promise<Buffer> {
    return buildMinimalPdfBuffer(title, html);
  }
}
