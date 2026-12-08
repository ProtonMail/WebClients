import { BaseModal } from './BaseModal';
import type { PageDriver } from './driver';

export class DocsDownloadModal extends BaseModal {
    constructor(driver: PageDriver) {
        super(driver, { submit: 'Continue downloading' });
    }
}
