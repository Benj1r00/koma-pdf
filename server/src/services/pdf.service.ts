import { PDFDocument } from "pdf-lib";
import sharp from "sharp";

const isPng = (buf: Buffer): boolean =>
  buf.length >= 8 &&
  buf[0] === 0x89 &&
  buf[1] === 0x50 &&
  buf[2] === 0x4e &&
  buf[3] === 0x47;

const isJpeg = (buf: Buffer): boolean =>
  buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;

export async function buildPdfFromImages(
  imageBuffers: Buffer[],
  onProgress?: (current: number, total: number) => void,
  signal?: AbortSignal,
): Promise<Buffer> {
  if (imageBuffers.length === 0) {
    throw new Error("Немає зображень для створення PDF");
  }

  const pdfDoc = await PDFDocument.create();
  const total = imageBuffers.length;

  for (let i = 0; i < total; i++) {
    if (signal?.aborted) {
      throw new Error("Завантаження скасовано користувачем");
    }

    const rawBuffer = imageBuffers[i]!;
    let embeddedImage;

    if (isPng(rawBuffer)) {
      embeddedImage = await pdfDoc.embedPng(rawBuffer);
    } else if (isJpeg(rawBuffer)) {
      embeddedImage = await pdfDoc.embedJpg(rawBuffer);
    } else {
      // pdf-lib підтримує лише PNG і JPEG, тому WebP/AVIF конвертуємо через sharp
      const convertedJpeg = await sharp(rawBuffer).jpeg({ quality: 92 }).toBuffer();
      embeddedImage = await pdfDoc.embedJpg(convertedJpeg);
    }

    const page = pdfDoc.addPage([embeddedImage.width, embeddedImage.height]);
    page.drawImage(embeddedImage, {
      x: 0,
      y: 0,
      width: embeddedImage.width,
      height: embeddedImage.height,
    });

    onProgress?.(i + 1, total);
  }

  if (signal?.aborted) {
    throw new Error("Завантаження скасовано користувачем");
  }

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
}
