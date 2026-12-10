import { render, screen } from '@testing-library/react';

import type { MspBillingSummary } from '@proton/shared/lib/interfaces/Msp';

import MonthlyCostCard from './MonthlyCostCard';

const billingSummary: MspBillingSummary = {
    BillingPeriod: '2026-12',
    ManagedCompanies: 4,
    TotalBilledLicenses: 2.9,
    TotalCost: 2027,
    TotalCostCurrency: 'EUR',
    CostPerLicense: 699,
    CostPerLicenseCurrency: 'EUR',
};

describe('MonthlyCostCard', () => {
    beforeEach(() => {
        render(<MonthlyCostCard billingSummary={billingSummary} />);
    });

    it('shows the total cost with the month of the billing period', () => {
        expect(screen.getByText('Total cost')).toBeInTheDocument();
        expect(screen.getByText('20.27 €')).toBeInTheDocument();
        expect(screen.getByText('December 2026')).toBeInTheDocument();
    });

    it('shows the average billable licenses as a whole number', () => {
        expect(screen.getByText('Billable licenses')).toBeInTheDocument();
        expect(screen.getByText('3')).toBeInTheDocument();
        expect(screen.getByText('Average')).toBeInTheDocument();
    });

    it('shows the number of companies billed in the month', () => {
        expect(screen.getByText('Companies')).toBeInTheDocument();
        expect(screen.getByText('4')).toBeInTheDocument();
        expect(screen.getByText('Billed')).toBeInTheDocument();
    });

    it('shows neither the cost per license nor the billing period stat', () => {
        expect(screen.queryByText('Cost per license')).not.toBeInTheDocument();
        expect(screen.queryByText('6.99 €')).not.toBeInTheDocument();
        expect(screen.queryByText('Billing period')).not.toBeInTheDocument();
    });
});
