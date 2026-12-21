import {createPlatformExportService} from '../exportPlugins';
import {selectWebSave} from './byteDelivery';
import {generateImageWeb} from './imageExport';
import {deliverPdfHtml} from './pdfDelivery';

/** Shared across modal close/reopen; the user operation is independent of preview/Tab state. */
export const webExportService = createPlatformExportService({
  selectSave: selectWebSave,
  deliverPdf: deliverPdfHtml,
  generateImage: generateImageWeb,
});
