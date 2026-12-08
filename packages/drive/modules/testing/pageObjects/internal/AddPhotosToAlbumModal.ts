import { BaseModal } from './BaseModal';
import { CreateAlbumModal } from './CreateAlbumModal';
import type { PageDriver, PageLocator } from './driver';

export class AddPhotosToAlbumModal extends BaseModal {
    readonly newAlbumButton: PageLocator;

    constructor(driver: PageDriver) {
        super(driver);

        // "Add 3 photos to a new album": a regex, as Vitest matches a string name in whole (Playwright by substring).
        this.newAlbumButton = this.modal.getByRole('button', { name: 'New album' });
    }

    async selectAlbum({ albumName, existing }: { albumName: string; existing: boolean }) {
        if (existing) {
            await this.modal.getByRole('list').getByText(albumName, { exact: true }).click();
        } else {
            await this.newAlbumButton.click();
            return new CreateAlbumModal(this.driver);
        }
    }

    async selectExistingAlbum(albumName: string) {
        await this.modal.getByRole('list').getByText(albumName).click();
    }
}
