import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import {
  extractApplicationPdfDocuments,
  extractPdfText,
} from '../pdfApplicationDocuments.js';

function createPdf(text = '') {
  const safeText = text.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)');
  const stream = safeText
    ? `BT /F1 12 Tf 50 750 Td (${safeText}) Tj ET`
    : 'BT ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, 'ascii');
}

function createScannedPdf() {
  const imageData = deflateSync(Buffer.from([255, 255, 255]));
  const imageStream = Buffer.concat([
    Buffer.from(`<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${imageData.length} >>\nstream\n`),
    imageData,
    Buffer.from('\nendstream'),
  ]);
  const content = Buffer.from('q 100 0 0 100 50 600 cm /Im0 Do Q');
  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    Buffer.from('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im0 6 0 R >> >> /Contents 4 0 R >>'),
    Buffer.concat([Buffer.from(`<< /Length ${content.length} >>\nstream\n`), content, Buffer.from('\nendstream')]),
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'),
    imageStream,
  ];

  let pdf = Buffer.from('%PDF-1.4\n');
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(pdf.length);
    pdf = Buffer.concat([pdf, Buffer.from(`${index + 1} 0 obj\n`), objects[index], Buffer.from('\nendobj\n')]);
  }
  const xrefOffset = pdf.length;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) xref += `${String(offset).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.concat([pdf, Buffer.from(xref)]);
}

function makeStorageClient({ folders = [], filesByPath = {}, blobsByPath = {} } = {}) {
  return {
    storage: {
      from: () => ({
        list: async path => ({ data: path === '3' ? folders : filesByPath[path] || [], error: null }),
        download: async path => ({ data: blobsByPath[path] || null, error: null }),
      }),
    },
  };
}

test('extracts readable medical evidence from a text PDF', async () => {
  const text = 'Prescription note: five days of medical leave are recommended. Follow up with the clinic on Monday.';
  const result = await extractPdfText(createPdf(text));
  assert.equal(result.status, 'readable');
  assert.match(result.text, /five days of medical leave/);
});

test('reports a PDF with no readable text as needing OCR or being empty', async () => {
  const result = await extractPdfText(createPdf());
  assert.equal(result.status, 'no_readable_text');
});

test('detects an image-only scanned PDF and reports that OCR is unavailable', async () => {
  const result = await extractPdfText(createScannedPdf());
  assert.equal(result.status, 'scanned');
});

test('handles corrupted and oversized PDFs without parsing them', async () => {
  assert.equal((await extractPdfText(Buffer.from('not a PDF'))).status, 'corrupt');
  assert.equal((await extractPdfText(Buffer.alloc(10 * 1024 * 1024 + 1))).status, 'oversized');
});

test('reports when an application has no PDF attachments', async () => {
  const result = await extractApplicationPdfDocuments(makeStorageClient(), 3);
  assert.equal(result.documentText, '');
  assert.deepEqual(result.documentWarnings, []);
});

test('flags an attached PDF with no text and reports that OCR is unavailable', async () => {
  const pdf = createPdf();
  const path = '3/file-token/scan.pdf';
  const storage = makeStorageClient({
    folders: [{ name: 'file-token', id: null, metadata: null }],
    filesByPath: { '3/file-token': [{ name: 'scan.pdf', id: 'object-2', metadata: { size: pdf.length } }] },
    blobsByPath: { [path]: new Blob([pdf], { type: 'application/pdf' }) },
  });

  const result = await extractApplicationPdfDocuments(storage, 3);
  assert.equal(result.documentText, '');
  assert.equal(result.documentWarnings[0]?.code, 'ocr_required');
  assert.match(result.documentWarnings[0]?.message || '', /OCR support is not installed/);
});

test('extracts PDF text from the existing application storage path', async () => {
  const pdf = createPdf('Medical evidence confirms that five days of leave are recommended for this synthetic test.');
  const path = '3/file-token/medical-note.pdf';
  const storage = makeStorageClient({
    folders: [{ name: 'file-token', id: null, metadata: null }],
    filesByPath: { '3/file-token': [{ name: 'medical-note.pdf', id: 'object-1', metadata: { size: pdf.length } }] },
    blobsByPath: { [path]: new Blob([pdf], { type: 'application/pdf' }) },
  });

  const result = await extractApplicationPdfDocuments(storage, 3);
  assert.match(result.documentText, /Medical evidence confirms that five days of leave are recommended/);
  assert.deepEqual(result.documentWarnings, []);
});
