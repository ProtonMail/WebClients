import { render, screen } from '@testing-library/react';

import { PLANS } from '@proton/payments/core/constants';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';

import { NoPaymentRequiredNote } from './NoPaymentRequiredNote';

describe('NoPaymentRequiredNote', () => {
    it('says no payment is required at this time', () => {
        render(<NoPaymentRequiredNote changedSubscription={undefined} hasPaymentMethod={false} taxFields={null} />);

        expect(screen.getByText('No payment is required at this time.')).toBeInTheDocument();
    });

    it('names the trial plan of the subscription the purchase changes when a payment method is saved', () => {
        render(
            <NoPaymentRequiredNote
                changedSubscription={buildSubscription(PLANS.MAIL, { IsTrial: true })}
                hasPaymentMethod
                taxFields={null}
            />
        );

        expect(
            screen.getByText(
                'You have a trial Mail Plus subscription. No payment is required at this time. Your subscription will be automatically renewed at the end of the trial period.'
            )
        ).toBeInTheDocument();
    });

    it('asks for a payment method for the trial plan of the subscription the purchase changes', () => {
        render(
            <NoPaymentRequiredNote
                changedSubscription={buildSubscription(PLANS.MAIL, { IsTrial: true })}
                hasPaymentMethod={false}
                taxFields={<div data-testid="tax-fields" />}
            />
        );

        expect(
            screen.getByText(
                'You have a trial Mail Plus subscription. If you would like to continue your subscription after the trial period, please add a payment method.'
            )
        ).toBeInTheDocument();
        expect(screen.getByTestId('tax-fields')).toBeInTheDocument();
    });

    it('says no payment is required at this time when the changed subscription is not in trial', () => {
        render(
            <NoPaymentRequiredNote
                changedSubscription={buildSubscription(PLANS.LUMO)}
                hasPaymentMethod
                taxFields={null}
            />
        );

        expect(screen.getByText('No payment is required at this time.')).toBeInTheDocument();
        expect(screen.queryByText(/You have a trial/)).not.toBeInTheDocument();
    });

    it('drops "at this time" for Pass basic', () => {
        render(
            <NoPaymentRequiredNote
                changedSubscription={undefined}
                hasPaymentMethod={false}
                taxFields={null}
                isPassBasic
            />
        );

        expect(screen.getByText('No payment is required.')).toBeInTheDocument();
    });

    it.each([true, false])(
        'shows the Pass basic copy instead of the trial copy (saved method: %s)',
        (hasPaymentMethod) => {
            render(
                <NoPaymentRequiredNote
                    changedSubscription={buildSubscription(PLANS.PASS_BUSINESS, { IsTrial: true })}
                    hasPaymentMethod={hasPaymentMethod}
                    taxFields={null}
                    isPassBasic
                />
            );

            expect(screen.getByText('No payment is required.')).toBeInTheDocument();
            expect(screen.queryByText(/You have a trial/)).not.toBeInTheDocument();
        }
    );
});
