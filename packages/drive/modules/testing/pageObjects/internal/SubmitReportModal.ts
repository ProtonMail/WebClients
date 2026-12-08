import { BaseModal } from './BaseModal';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class SubmitReportModal extends BaseModal {
    async verifyCategory(categoryName: string) {
        await this.driver.expect.text(this.modal.getByRole('button', { name: 'Category' }), categoryName, {
            message: `Category ${categoryName} should be selected`,
        });
    }

    async verifyTextArea(text: string) {
        const textAreaElement = this.driver.actions.css(this.modal, '.textarea');

        await this.driver.expect.text(textAreaElement, new RegExp(escape(text)), { message: `Should contain ${text}` });
    }
}
