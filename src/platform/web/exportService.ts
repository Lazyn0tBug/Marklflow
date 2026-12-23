import {createPlatformExportService} from '../exportPlugins';
import {deliverArchiveWeb} from './archiveWriter';
import {selectWebSave} from './byteDelivery';
import {generateImagePageEntriesWeb, generateImageWeb} from './imageExport';
import {deliverPdfHtml} from './pdfDelivery';

/** Shared across modal close/reopen; the user operation is independent of preview/Tab state. */
export const webExportService = createPlatformExportService({
  selectSave: selectWebSave,
  deliverArchive: deliverArchiveWeb,
  deliverPdf: deliverPdfHtml,
  generateImage: generateImageWeb,
  generateImagePageEntries: generateImagePageEntriesWeb,
  preferAuthorizedResources: false,
});
