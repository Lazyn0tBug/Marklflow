import {
  inspectDocx,
  prepareExportContent,
  encodeEditableSource,
  generatePdfHtml,
  generateMarkdownBundle,
  generateExportHtml,
  exportDocumentToDocx,
  countPages as countPagesFromCapture,
} from '@marklflow/engine';

import {ExportService} from '../../application/exports/exportService';

import {deliverPdfHtml} from './pdfDelivery';
import {generateImageWeb} from './imageExport';

import {selectWebSave} from './byteDelivery';
/** Shared across modal close/reopen; the user operation is independent of preview/Tab state. */
export const webExportService = new ExportService({
  prepare: prepareExportContent,
  inspectDocx,
  encodeEditableSource,
  generatePdfHtml,
  generateMarkdownBundle,
  generateHtml: generateExportHtml,
  generateDocx: exportDocumentToDocx,
  selectSave: selectWebSave,
  deliverPdf: deliverPdfHtml,
  generateImage: generateImageWeb,
  countPages: countPagesFromCapture,
});
