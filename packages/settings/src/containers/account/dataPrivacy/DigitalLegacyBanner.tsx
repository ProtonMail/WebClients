import { Link } from 'react-router-dom';

import { c } from 'ttag';

import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { PromotionBanner } from '@proton/components/containers/banner/PromotionBanner';
import { IcArrowRight } from '@proton/icons/icons/IcArrowRight';
import { IcUsers } from '@proton/icons/icons/IcUsers';
import { BRAND_NAME } from '@proton/shared/lib/constants';

interface Props {
    /** The Recovery › Emergency access subpage */
    to: string;
}

const DigitalLegacyBanner = ({ to }: Props) => {
    const setUpLabel = c('Action').t`Set up emergency access`;

    return (
        <PromotionBanner
            rounded="xl"
            mode="banner"
            contentCentered={false}
            icon={<IcUsers size={6} className="color-primary" />}
            description={
                <>
                    <strong>{c('Title').t`Make a plan for your digital legacy`}</strong>
                    <br />
                    {c('Description')
                        .t`With emergency access, decide what becomes of your data if something happens to you, and choose trusted contacts who can securely access your ${BRAND_NAME} Account when you can't.`}
                </>
            }
            cta={
                // Under the text on small screens: centered, with its label. Next to it from md up: the arrow only
                <div className="flex justify-center md:justify-end">
                    <ButtonLike as={Link} to={to} shape="ghost" className="md:hidden inline-flex items-center gap-2">
                        {setUpLabel}
                        <IcArrowRight className="rtl:mirror" />
                    </ButtonLike>
                    <ButtonLike as={Link} to={to} shape="ghost" icon className="hidden md:inline-flex">
                        <IcArrowRight alt={setUpLabel} className="rtl:mirror" />
                    </ButtonLike>
                </div>
            }
        />
    );
};

export default DigitalLegacyBanner;
