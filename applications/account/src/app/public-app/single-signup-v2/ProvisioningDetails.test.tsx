import { render, screen } from '@testing-library/react';

import { ADDON_NAMES, CYCLE, PLANS } from '@proton/payments/core/constants';
import { createMockModel } from '@proton/payments/testing/signup';

import type { SignupProvisioning } from '../signup/orgProvisioning';
import { ProvisioningPaymentMethod } from '../signup/orgProvisioning';
import { ProvisioningDetails } from './ProvisioningDetails';

const provisioning: SignupProvisioning = {
    OrganizationName: 'NewCo AG',
    AdminDisplayName: 'Jane Doe',
    AdminEmail: 'jane@newco.example',
    BillingAddress: { CountryCode: 'CH', State: null, ZipCode: '1228', City: 'Plan-les-Ouates' },
    InvoiceEmail: '',
    Taxable: true,
    PaymentMethod: ProvisioningPaymentMethod.Card,
    PaymentTermsDays: 0,
    Cycle: CYCLE.YEARLY,
    Currency: 'CHF',
    Plans: { [PLANS.BUNDLE_PRO_2024]: 1 },
    Codes: [],
};

const renderDetails = (planIDs: Record<string, number>) =>
    render(
        <ProvisioningDetails
            provisioning={provisioning}
            planIDs={planIDs}
            plansMap={createMockModel().plansMap}
            cycle={CYCLE.YEARLY}
            currency="CHF"
            step={1}
        />
    );

describe('ProvisioningDetails', () => {
    it('lists the MSP addon in the plan details of an MSP deal', () => {
        renderDetails({ [PLANS.PASS_BUSINESS]: 1, [ADDON_NAMES.MSP_PASS_BUSINESS]: 1 });

        expect(screen.getByText('Managed service provider (MSP)')).toBeInTheDocument();
    });

    it('leaves it out of other deals', () => {
        renderDetails({ [PLANS.PASS_BUSINESS]: 1 });

        expect(screen.queryByText('Managed service provider (MSP)')).not.toBeInTheDocument();
    });
});
