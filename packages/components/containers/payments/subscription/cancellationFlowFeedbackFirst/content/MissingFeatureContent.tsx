import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter as ModalTwoFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader as ModalTwoHeader } from '@proton/atoms/Modal/ModalHeader';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { getBlogURL } from '@proton/shared/lib/helpers/url';
import bell from '@proton/styles/assets/img/illustrations/bell.svg';
import inkPen from '@proton/styles/assets/img/illustrations/ink-pen.svg';

import { CallToActionBanner } from '../components/CallToActionBanner';

interface Props {
    onKeepPlan: () => void;
    onContinueCancelling: () => void;
}

export const MissingFeatureContent = ({ onKeepPlan, onContinueCancelling }: Props) => {
    const cards = [
        {
            image: inkPen,
            title: c('Missing feature').t`Submit your ideas`,
            description: c('Missing feature')
                .t`Request a feature or vote on ideas from other users in our feedback forum.`,
            ctaText: c('Missing feature').t`Request a feature`,
            ctaHref: 'https://protonmail.uservoice.com/',
        },
        {
            image: bell,
            title: c('Missing feature').t`Check out the latest product updates`,
            description: c('Missing feature').t`See how ${BRAND_NAME} apps are evolving with your feedback.`,
            ctaText: c('Missing feature').t`Explore the latest news`,
            ctaHref: getBlogURL('/product-updates'),
        },
    ];

    return (
        <>
            <ModalTwoHeader title={c('Missing feature').t`Make your voice heard`} titleClassName="text-4xl" />
            <ModalTwoContent>
                <p className="color-norm">
                    {c('Missing feature')
                        .t`Your feedback helps us improve. Whether you've spotted a bug, want a new feature, or think something could work differently, we'd love to hear from you.`}
                </p>

                <div className="border border-weak rounded-lg overflow-hidden mt-8">
                    {cards.map(({ image, title, description, ctaText, ctaHref }, index) => {
                        return (
                            <CallToActionBanner
                                key={title}
                                image={image}
                                title={title}
                                description={description}
                                ctaText={ctaText}
                                ctaHref={ctaHref}
                                index={index}
                            />
                        );
                    })}
                </div>
            </ModalTwoContent>
            <ModalTwoFooter className="flex justify-end gap-2">
                <Button shape="outline" color="weak" onClick={onKeepPlan}>
                    {c('Missing feature').t`Keep current plan`}
                </Button>
                <Button color="danger" onClick={onContinueCancelling}>
                    {c('Missing feature').t`Continue cancelling`}
                </Button>
            </ModalTwoFooter>
        </>
    );
};
