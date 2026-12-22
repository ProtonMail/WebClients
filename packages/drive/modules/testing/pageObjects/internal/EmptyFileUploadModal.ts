import { BaseModal } from './BaseModal';
import type { PageDriver } from './driver';

/** "Upload empty file?": the app asks before uploading a 0-byte file, before the transfer manager opens. */
export class EmptyFileUploadModal extends BaseModal {
    constructor(driver: PageDriver) {
        super(driver, { submit: 'Upload anyway' });
    }
}
