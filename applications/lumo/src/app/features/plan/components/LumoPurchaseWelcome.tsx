import { useContext } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import Modal, { ModalContext } from '@proton/components/components/modalTwo/Modal';
import ModalContent from '@proton/components/components/modalTwo/ModalContent';
import { ModalHeaderCloseButton } from '@proton/components/components/modalTwo/ModalHeader';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import { getLumoPlanDetails } from '@proton/lumo-plans/components/utils';
import { getLumoTierAllFeatures } from '@proton/payments-hooks/features/lumo';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import lumoCat from '@proton/styles/assets/img/lumo/lumo-cat-happy.svg';

import type { IconName } from '../../../components/LumoIcon/LumoIcon';
import { LumoIcon } from '../../../components/LumoIcon/LumoIcon';

import './LumoPurchaseWelcome.scss';

/**
 * What the welcome lists, in order, and the icon of each (Figma, Payments page: Purchase / 5 Welcome): usage, Skills
 * and Projects, images, then the rest. Ids come from `getLumoTierAllFeatures`; a feature not listed here goes last.
 */
const WELCOME_FEATURE_GROUPS: { icon: IconName; ids: readonly string[] }[] = [
    { icon: 'Zap', ids: ['lumo-more-usage', 'lumo-twice-basic-usage', 'lumo-five-times-plus-usage'] },
    { icon: 'Folder', ids: ['lumo-more-skills-projects-tasks', 'lumo-maximum-skills-projects'] },
    {
        icon: 'Image',
        ids: ['lumo-more-image-generation', 'lumo-extended-image-generation', 'lumo-maximum-image-generation'],
    },
    { icon: 'CodeXml', ids: ['lumo-code'] },
    { icon: 'KeyRound', ids: ['lumo-api-access'] },
];

const getWelcomeFeatures = (tier: LumoTierPlan) => {
    return getLumoTierAllFeatures(tier)
        .map(({ id, text }) => {
            const index = WELCOME_FEATURE_GROUPS.findIndex(({ ids }) => ids.includes(id));
            const group = index === -1 ? undefined : WELCOME_FEATURE_GROUPS[index];
            return { id, text, icon: group?.icon ?? 'Check', order: group ? index : WELCOME_FEATURE_GROUPS.length };
        })
        .sort((a, b) => a.order - b.order);
};

interface WelcomeContentProps {
    /** Newly activated paid tier whose benefits are shown. */
    tier: LumoTierPlan;
}

const WelcomeContent = ({ tier }: WelcomeContentProps) => {
    const { id, onClose } = useContext(ModalContext);
    const { title: planName } = getLumoPlanDetails(tier);
    // translator: Title after purchase. ${planName} is the user's newly activated plan.
    const title = c('collider_2025:Title').t`Welcome to ${planName}`;
    const features = getWelcomeFeatures(tier);

    return (
        <>
            <ModalHeaderCloseButton buttonProps={{ className: 'lumo-purchase-welcome__close absolute' }} />
            <ModalContent unstyled className="lumo-purchase-welcome__body px-8 pb-6">
                <img src={lumoCat} width={48} height={48} alt="" className="block mx-auto mb-2" />
                <h2 id={id} className="m-0 lumo-headline-small text-center">
                    {title}
                </h2>
                <p className="mt-2 mb-0 lumo-body-large text-center lumo-color-glyph-mid">
                    {c('collider_2025:Info').t`Your subscription is active. Here's what you just unlocked:`}
                </p>
                <ul className="unstyled flex flex-column gap-3 mt-10 mb-6 px-5 lumo-body-large">
                    {features.map(({ id, text, icon }) => (
                        <li key={id} className="flex items-center gap-2">
                            <LumoIcon
                                name={icon}
                                size={16}
                                className="shrink-0 lumo-color-glyph-brand-text"
                                aria-hidden="true"
                            />
                            {text}
                        </li>
                    ))}
                </ul>
                <Button fullWidth color="norm" size="large" onClick={onClose} className="radius-full">
                    {
                        // translator: Button closing the welcome dialog. ${planName} is the user's newly activated plan.
                        c('collider_2025:Action').t`Start using ${planName}`
                    }
                </Button>
            </ModalContent>
        </>
    );
};

interface LumoPurchaseWelcomeProps extends WelcomeContentProps {
    /** Open state and close handlers supplied by the modal provider. */
    modalProps: ModalStateProps;
}

const LumoPurchaseWelcome = ({ modalProps, tier }: LumoPurchaseWelcomeProps) => (
    <Modal {...modalProps} className="lumo-purchase-welcome">
        <WelcomeContent tier={tier} />
    </Modal>
);

export default LumoPurchaseWelcome;
