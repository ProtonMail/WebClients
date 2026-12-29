import { screen } from '@testing-library/react';

import { clearAll, renderWithProviders } from '@proton/components/containers/contacts/tests/vitest/render';
import type { ImportContactsModel } from '@proton/shared/lib/interfaces/contacts/Import';
import { IMPORT_STEPS } from '@proton/shared/lib/interfaces/contacts/Import';

import ContactImportSummary from './ContactImportSummary';

describe('ContactImportSummary', () => {
    beforeEach(clearAll);

    it.each([
        { totalImported: 2, variant: 'info', message: /Contacts successfully imported/ },
        { totalImported: 1, variant: 'warning', message: /1 out of 2 contacts successfully imported/ },
        { totalImported: 0, variant: 'danger', message: /No contact could be imported/ },
    ])(
        'shows a $variant banner when $totalImported of 2 contacts were imported',
        ({ totalImported, variant, message }) => {
            const model: ImportContactsModel = {
                step: IMPORT_STEPS.SUMMARY,
                parsedVcardContacts: [{ fn: [] }, { fn: [] }],
                importedContacts: [],
                totalEncrypted: totalImported,
                totalImported,
                errors: [],
                loading: false,
                categories: [],
            };

            renderWithProviders(<ContactImportSummary model={model} setModel={vi.fn()} />);

            const banner = screen.getByTestId('banner');
            expect(banner).toHaveClass(`banner--${variant}`);
            expect(banner.textContent).toMatch(message);
        }
    );
});
