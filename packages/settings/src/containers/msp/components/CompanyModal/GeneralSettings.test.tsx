import { fireEvent, render, screen } from '@testing-library/react';

import { ORGANIZATION_STATE } from '@proton/shared/lib/constants';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import type { MspCompany } from '../../types';
import GeneralSettings from './GeneralSettings';
import { CompanyModalProvider } from './context';

const company: MspCompany = {
    id: 'company-id',
    name: 'Acme',
    assignedSeats: 4,
    usedSeats: 3,
    status: ORGANIZATION_STATE.ACTIVE,
    managers: [],
};

const renderGeneralSettings = (initial?: MspCompany) =>
    render(
        <CompanyModalProvider mode={initial ? 'edit' : 'add'} initial={initial} onSave={vi.fn()}>
            <GeneralSettings />
        </CompanyModalProvider>
    );

const getLicensesInput = () => screen.getByLabelText('Allocated licenses') as HTMLInputElement;

describe('GeneralSettings', () => {
    describe('with MspV2 on', () => {
        beforeEach(() => {
            mockUseFlag(true);
        });

        it('starts a new company at 1 license and cannot go below 1', () => {
            renderGeneralSettings();

            expect(getLicensesInput().value).toBe('1');
            expect(screen.getByTestId('decrease-addon-msp-company-licenses')).toBeDisabled();
        });

        it('cannot go below the licenses that the company uses', () => {
            renderGeneralSettings(company);

            fireEvent.click(screen.getByTestId('decrease-addon-msp-company-licenses'));

            expect(getLicensesInput().value).toBe('3');
            expect(screen.getByTestId('decrease-addon-msp-company-licenses')).toBeDisabled();
        });

        it('adds a license', () => {
            renderGeneralSettings(company);

            fireEvent.click(screen.getByTestId('increase-addon-msp-company-licenses'));

            expect(getLicensesInput().value).toBe('5');
        });
    });

    describe('with MspV2 off', () => {
        beforeEach(() => {
            mockUseFlag(false);
        });

        it('keeps the old license counter, which cannot go below the licenses that the company uses', () => {
            renderGeneralSettings(company);

            fireEvent.click(screen.getByLabelText('Decrease licenses'));

            expect(getLicensesInput().value).toBe('3');
            expect(screen.getByLabelText('Decrease licenses')).toBeDisabled();
            expect(screen.queryByTestId('decrease-addon-msp-company-licenses')).not.toBeInTheDocument();
        });

        it('adds a license with the old license counter', () => {
            renderGeneralSettings(company);

            fireEvent.click(screen.getByLabelText('Increase licenses'));

            expect(getLicensesInput().value).toBe('5');
        });
    });
});
