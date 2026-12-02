import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Loader } from '@proton/atoms/Loader/Loader';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import { LumoLimitUpsellModal } from '../../../components/Modals/LumoLimitUpsellModal';
import { LumoPlusLimitModal } from '../../../components/Modals/LumoPlusLimitModal';
import { useLimitUpgrade } from '../../plan/useLimitUpgrade';
import { useLumoLimits } from '../../plan/useLumoLimits';

export const ProjectLimitModal = (modalProps: ModalProps) => {
    // Before the Lumo 2026 plans, the project popup always sold Lumo Plus.
    const upgrade = useLimitUpgrade('checkout');

    if (!upgrade.isLumoPlans2026) {
        return <LegacyProjectLimitModal {...modalProps} />;
    }
    if (upgrade.isLoading) {
        return <Loader />;
    }
    if (upgrade.path === 'checkout' && upgrade.plan) {
        return <LumoLimitUpsellModal {...modalProps} feature="projects" plan={upgrade.plan} />;
    }
    return <ProjectLimitReachedModal {...modalProps} isAdminPath={upgrade.path === 'admin'} />;
};

/** With `LumoPlans2026` off: unchanged. */
const LegacyProjectLimitModal = (modalProps: ModalProps) => {
    // translator: Title of the project upgrade modal. ${PLAN_NAMES[PLANS.LUMO]} is the paid plan name.
    const title = c('collider_2025:Title').t`More Projects with ${PLAN_NAMES[PLANS.LUMO]}`;
    // translator: Upgrade description. ${PLAN_NAMES[PLANS.LUMO]} is the paid plan name.
    const description = c('collider_2025:Info')
        .t`Upgrade to ${PLAN_NAMES[PLANS.LUMO]} to create unlimited projects, unlock advanced AI models, and more.`;
    // translator: Upgrade benefit in the project limit modal. Projects are Lumo workspaces that group chats, instructions, and files; the paid plan has no limit on the number of projects a user can create.
    const limitFeature = c('collider_2025:Feature').t`Unlimited projects`;

    return <LumoPlusLimitModal {...modalProps} title={title} description={description} limitFeature={limitFeature} />;
};

interface ProjectLimitReachedModalProps extends ModalProps {
    isAdminPath: boolean;
}

/** Nothing to buy, or an organization member who asks their admin for a seat. */
const ProjectLimitReachedModal = ({ isAdminPath, ...modalProps }: ProjectLimitReachedModalProps) => {
    const {
        limits: { maxProjects },
    } = useLumoLimits();

    // translator: Heading shown when the user cannot create another project on their current plan.
    const title = c('collider_2025:Title').t`You've reached your project limit`;
    // translator: Current plan allowance in the project limit dialog.
    const limitText = c('collider_2025:Info').ngettext(
        msgid`Your current plan includes up to ${maxProjects} project.`,
        `Your current plan includes up to ${maxProjects} projects.`,
        maxProjects
    );
    const nextStep = isAdminPath
        ? // translator: Guidance for an organization member without a paid seat. ${LUMO_SHORT_APP_NAME} is the product name.
          c('collider_2025:Info')
              .t`Ask your organization's administrator for a ${LUMO_SHORT_APP_NAME} seat to create more projects.`
        : // translator: Explains how to free up room at the project limit.
          c('collider_2025:Info').t`Delete a project to create another.`;

    return (
        <ModalTwo {...modalProps} size="small">
            <ModalTwoHeader title={title} />
            <ModalTwoContent>
                <p className="m-0 lumo-color-glyph-mid">{`${limitText} ${nextStep}`}</p>
            </ModalTwoContent>
            <ModalTwoFooter className="justify-end">
                <Button color="norm" onClick={modalProps.onClose}>
                    {c('collider_2025:Action').t`Got it`}
                </Button>
            </ModalTwoFooter>
        </ModalTwo>
    );
};
