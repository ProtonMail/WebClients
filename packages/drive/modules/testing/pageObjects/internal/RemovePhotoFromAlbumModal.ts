import { BaseModal } from './BaseModal';
import type { PageDriver, PageLocator } from './driver';

export class RemovePhotoFromAlbumModal extends BaseModal {
    readonly removeWithoutSaving: PageLocator;

    constructor(driver: PageDriver) {
        super(driver);

        this.removeWithoutSaving = driver.root.getByRole('button', { name: 'Remove without saving' });
    }
}
