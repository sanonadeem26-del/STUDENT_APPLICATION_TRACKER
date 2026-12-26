import { PDFParse } from 'pdf-parse';

const MAX_PDF_BYTES = 10 * 1024 * 1024;
const MAX_PDF_TEXT_CHARS = 24000;
const MIN_READABLE_TEXT_CHARS = 40;
const ATTACHMENT_BUCKET = 'application-attachments';

function warning(code, message) {
  return { code, message };
}

export async function extractPdfText(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { text: '', status: 'empty' };
  }

  if (buffer.length > MAX_PDF_BYTES) {
    return { text: '', status: 'oversized' };
  }

  const signature = buffer.subarray(0, 1024).toString('latin1');
  if (!/%PDF-/.test(signature)) {
    return { text: '', status: 'corrupt' };
  }

  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    const text = String(result?.text || '')
      .replace(/\u0000/g, '')
      .replace(/^--\s+\d+\s+of\s+\d+\s+--\s*$/gim, '')
      .replace(/[\t ]+\n/g, '\n')
      .trim();

    if (text.replace(/\s/g, '').length < MIN_READABLE_TEXT_CHARS) {
      let containsImages = false;
      try {
        const images = await parser.getImage({
          imageThreshold: 0,
          imageDataUrl: false,
          imageBuffer: false,
        });
        containsImages = (images?.pages || []).some(page => page.images?.length > 0);
      } catch {
        // Keep the no-readable-text classification if image inspection fails.
      }
      return { text: '', status: containsImages ? 'scanned' : 'no_readable_text' };
    }

    return { text: text.slice(0, MAX_PDF_TEXT_CHARS), status: 'readable' };
  } catch {
    return { text: '', status: 'corrupt' };
  } finally {
    await parser.destroy().catch(() => {});
  }
}

export async function extractApplicationPdfDocuments(storageClient, applicationId) {
  const { data: folders, error: folderError } = await storageClient
    .storage
    .from(ATTACHMENT_BUCKET)
    .list(String(applicationId), { limit: 100 });

  if (folderError) {
    throw new Error('Unable to read uploaded documents for this application.');
  }

  const attachmentFolders = (folders || []).filter(
    item => !item.id && !item.metadata && item.name
  );
  const extractedDocuments = [];
  const documentWarnings = [];
  let remainingTextChars = MAX_PDF_TEXT_CHARS;
  let contextLimitReported = false;

  for (const folder of attachmentFolders) {
    const { data: files, error: filesError } = await storageClient
      .storage
      .from(ATTACHMENT_BUCKET)
      .list(`${applicationId}/${folder.name}`, { limit: 100 });

    if (filesError) {
      throw new Error('Unable to read uploaded documents for this application.');
    }

    const pdfFiles = (files || []).filter(file => /\.pdf$/i.test(file.name || ''));
    for (const file of pdfFiles) {
      if (Number(file.metadata?.size) > MAX_PDF_BYTES) {
        documentWarnings.push(warning(
          'oversized_pdf',
          'A PDF exceeded the 10 MB analysis limit and was not analyzed.'
        ));
        continue;
      }

      const path = `${applicationId}/${folder.name}/${file.name}`;
      const { data: blob, error: downloadError } = await storageClient
        .storage
        .from(ATTACHMENT_BUCKET)
        .download(path);

      if (downloadError || !blob) {
        throw new Error('Unable to read uploaded documents for this application.');
      }

      const buffer = Buffer.from(await blob.arrayBuffer());
      const extracted = await extractPdfText(buffer);

      if (extracted.status === 'oversized') {
        documentWarnings.push(warning(
          'oversized_pdf',
          'A PDF exceeded the 10 MB analysis limit and was not analyzed.'
        ));
      } else if (extracted.status === 'corrupt') {
        documentWarnings.push(warning(
          'corrupt_pdf',
          'A PDF could not be read and was excluded from analysis.'
        ));
      } else if (extracted.status === 'scanned') {
        documentWarnings.push(warning(
          'ocr_required',
          'A scanned PDF was detected, but OCR support is not installed, so its contents were not analyzed.'
        ));
      } else if (extracted.status === 'empty' || extracted.status === 'no_readable_text') {
        documentWarnings.push(warning(
          'ocr_required',
          'A PDF had no extractable text and may be empty. OCR support is not installed, so image-based content cannot be analyzed.'
        ));
      } else if (remainingTextChars > 0) {
        const text = extracted.text.slice(0, remainingTextChars);
        extractedDocuments.push(text);
        remainingTextChars -= text.length;
        if (text.length < extracted.text.length && !contextLimitReported) {
          contextLimitReported = true;
          documentWarnings.push(warning(
            'text_limit',
            'The combined PDF text exceeded the analysis context limit; later text was omitted.'
          ));
        }
      } else if (!contextLimitReported) {
        contextLimitReported = true;
        documentWarnings.push(warning(
          'text_limit',
          'The combined PDF text exceeded the analysis context limit; later text was omitted.'
        ));
      }
    }
  }

  return {
    documentText: extractedDocuments
      .map((text, index) => `PDF ${index + 1}\n${text}`)
      .join('\n\n'),
    documentWarnings,
  };
}
