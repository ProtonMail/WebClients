import { BaseModal } from './BaseModal';
import { LeaveShareModalText } from './constants';

export class LeaveShareModal extends BaseModal {
    async verifyModalTexts() {
        await this.waitForOpened();
        await this.verifyHeaderText(LeaveShareModalText.header);
        await this.verifyDescriptionText(LeaveShareModalText.text);
    }
}
