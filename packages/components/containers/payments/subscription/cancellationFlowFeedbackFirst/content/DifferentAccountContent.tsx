import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter as ModalTwoFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader as ModalTwoHeader } from '@proton/atoms/Modal/ModalHeader';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';
import accounts from '@proton/styles/assets/img/illustrations/accounts.svg';
import envelopeAddress from '@proton/styles/assets/img/illustrations/envelope-address.svg';

import { CallToActionBanner } from '../components/CallToActionBanner';

interface Props {
    onKeepPlan: () => void;
    onContinueCancelling: () => void;
}

export const DifferentAccountContent = ({ onKeepPlan, onContinueCancelling }: Props) => {
    const cards = [
        {
            image: accounts,
            title: c('Title').t`Already have multiple accounts?`,
            description: c('Description')
                .t`You can merge addresses into one main ${BRAND_NAME} account using our support guide.`,
            ctaText: c('Link').t`Learn how`,
            ctaHref: getKnowledgeBaseUrl('/combine-accounts'),
        },
        {
            image: envelopeAddress,
            title: c('Title').t`Create new addresses easily`,
            description: c('Description')
                .t`Add extra addresses to your account or use Hide My Email aliases to keep your inbox private.`,
            ctaText: c('Link').t`Manage addresses`,
            ctaHref: '/identity-addresses',
            isSettingsLink: true,
        },
    ];

    return (
        <>
            <ModalTwoHeader title={c('Title').t`Use one account for all your addresses`} titleClassName="text-4xl" />
            <ModalTwoContent>
                <p className="color-norm">
                    {c('Description')
                        .t`You can manage multiple ${BRAND_NAME} addresses from a single account, without switching. Aliases and address management tools help keep everything in one inbox.`}
                </p>

                <div className="border border-weak rounded-lg overflow-hidden mt-8">
                    {cards.map(({ image, title, description, ctaText, ctaHref, isSettingsLink }, index) => {
                        return (
                            <CallToActionBanner
                                key={title}
                                image={image}
                                title={title}
                                description={description}
                                ctaText={ctaText}
                                ctaHref={ctaHref}
                                isSettingsLink={isSettingsLink}
                                index={index}
                            />
                        );
                    })}
                </div>
            </ModalTwoContent>
            <ModalTwoFooter className="flex justify-end gap-2">
                <Button shape="outline" color="weak" onClick={onKeepPlan}>
                    {c('Action').t`Keep current plan`}
                </Button>
                <Button color="danger" onClick={onContinueCancelling}>
                    {c('Action').t`Continue cancelling`}
                </Button>
            </ModalTwoFooter>
        </>
    );
};
