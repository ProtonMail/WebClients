import { c } from 'ttag';

import { IcFileLines } from '@proton/icons/icons/IcFileLines';
import { getSimplePriceString } from '@proton/payments/core/price-format';
import type { MspBillingSummary } from '@proton/shared/lib/interfaces/Msp';
import clsx from '@proton/utils/clsx';

import { formatBillingPeriod } from '../helpers/billingPeriod';

interface Props {
    billingSummary: MspBillingSummary;
}

const LegacyCurrentCostCard = ({ billingSummary }: Props) => {
    const stats = [
        { label: c('Label').t`Billing period`, value: formatBillingPeriod(billingSummary.BillingPeriod) },
        { label: c('Label').t`Managed Companies`, value: String(billingSummary.ManagedCompanies) },
        { label: c('Label').t`Billable licenses`, value: Math.round(billingSummary.TotalBilledLicenses) },
        {
            label: c('Label').t`Cost per license`,
            value: getSimplePriceString(billingSummary.CostPerLicenseCurrency, billingSummary.CostPerLicense),
        },
    ];

    return (
        <div className="border border-norm rounded-lg shadow-norm px-6 py-6 flex flex-column gap-6">
            <div className="flex flex-column md:flex-row md:items-start md:justify-space-between gap-2">
                <div className="flex items-center gap-2">
                    <IcFileLines className="shrink-0" />
                    <p className="m-0 text-bold text-lg">{c('Title').t`Current cost`}</p>
                </div>
                <div className="flex flex-column md:items-end">
                    <p className="m-0 text-bold text-7xl">
                        {getSimplePriceString(billingSummary.TotalCostCurrency, billingSummary.TotalCost)}
                    </p>
                    <p className="m-0 text-sm color-weak">{c('Label').t`Total cost`}</p>
                </div>
            </div>
            <div className="grid grid-cols-2 md:flex md:flex-nowrap gap-4 md:gap-8">
                {stats.map(({ label, value }, index) => (
                    <div
                        key={label}
                        className={clsx(
                            'flex flex-column gap-1 md:w-auto md:flex-1',
                            index === stats.length - 1 && 'md:items-end'
                        )}
                    >
                        <p className="m-0 text-bold">{value}</p>
                        <p className="m-0 text-sm color-weak">{label}</p>
                    </div>
                ))}
            </div>
        </div>
    );
};

export default LegacyCurrentCostCard;
