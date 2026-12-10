import { c } from 'ttag';

import { getSimplePriceString } from '@proton/payments/core/price-format';
import type { MspBillingSummary } from '@proton/shared/lib/interfaces/Msp';

import { formatBillingMonth } from '../helpers/billingPeriod';

interface StatProps {
    label: string;
    value: string;
    detail: string;
}

const Stat = ({ label, value, detail }: StatProps) => {
    return (
        <div className="flex flex-column">
            <p className="m-0 text-bold">{label}</p>
            <p className="m-0 text-bold text-2xl">{value}</p>
            <p className="m-0 text-sm color-weak">{detail}</p>
        </div>
    );
};

interface Props {
    billingSummary: MspBillingSummary;
}

const MonthlyCostCard = ({ billingSummary }: Props) => {
    return (
        <div
            className="border border-norm rounded-lg shadow-norm px-6 py-6 flex flex-column md:flex-row md:items-end md:justify-space-between gap-6"
            data-testid="msp-monthly-cost-card"
        >
            <div className="flex flex-column">
                <p className="m-0 text-bold">{c('Label').t`Total cost`}</p>
                <p className="m-0 text-bold text-7xl">
                    {getSimplePriceString(billingSummary.TotalCostCurrency, billingSummary.TotalCost)}
                </p>
                <p className="m-0 text-sm color-weak">{formatBillingMonth(billingSummary.BillingPeriod)}</p>
            </div>
            <div className="flex flex-nowrap gap-8 md:gap-14">
                <Stat
                    label={c('Label').t`Billable licenses`}
                    value={String(Math.round(billingSummary.TotalBilledLicenses))}
                    detail={c('Label').t`Average`}
                />
                <Stat
                    label={c('Label').t`Companies`}
                    value={String(billingSummary.ManagedCompanies)}
                    detail={c('Label').t`Billed`}
                />
            </div>
        </div>
    );
};

export default MonthlyCostCard;
