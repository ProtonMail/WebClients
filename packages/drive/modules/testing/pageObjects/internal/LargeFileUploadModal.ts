import { BaseModal } from './BaseModal';
import type { PageDriver } from './driver';

export class LargeFileUploadModal extends BaseModal {
    constructor(driver: PageDriver) {
        super(driver, { submit: 'Upload anyway' });
    }
}
