import { useRef, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Loader } from '@proton/atoms/Loader/Loader';
import InputFieldStacked from '@proton/components/components/inputFieldStacked/InputFieldStacked';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import { SideDrawer } from '@proton/components/components/sideDrawer/SideDrawer';
import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';

import type { Gateway, GatewayDto } from '../../../../types/Gateway';
import { GatewayCountrySelection } from '../../GatewayCountrySelection';
import { useGatewaysChartViewContext } from '../GatewaysChartViewContext';
import { GatewayFormSection } from './GatewayFormSection';
import { ReviewGatewayModal } from './ReviewGatewayModal';
import { GatewayAccessSelection } from './access/GatewayAccessSelection';
import { summariseAccess, summariseServers } from './gatewayFormSummary';
import { GatewayNameChecklist } from './name/GatewayNameChecklist';
import { useGatewayForm } from './useGatewayForm';

import './GatewayFormDrawer.scss';

type GatewayFormSectionName = 'servers' | 'users';

interface Props extends ModalStateProps {
    otherGatewayNames: readonly string[];
    gateway?: Gateway;
    onSubmit: (model: GatewayDto) => Promise<boolean>;
}

export const GatewayFormDrawer = ({ otherGatewayNames, gateway, onSubmit, ...modalProps }: Props) => {
    const { locations, ownedCount, usedCount, users, groups, countryOptions } = useGatewaysChartViewContext();
    const {
        model,
        changeModel,
        nameRules,
        addedCount,
        deletedDedicatedIPs,
        deletedIpsLoading,
        canReview,
        incomplete,
        reviewHint,
        chosenPlaces,
        serverCount,
        heldQuantities,
    } = useGatewayForm(otherGatewayNames, gateway);
    const isEditing = gateway !== undefined;

    const [openSection, setOpenSection] = useState<GatewayFormSectionName | undefined>('servers');
    const toggleSection = (section: GatewayFormSectionName) =>
        setOpenSection((current) => (current === section ? undefined : section));
    const [reviewing, setReviewing] = useState(false);
    const [reveal, setReveal] = useState<{ section: GatewayFormSectionName; count: number }>();
    const nameInputRef = useRef<HTMLInputElement>(null);

    const revealSection = (section: GatewayFormSectionName) => {
        setOpenSection(section);
        setReveal((current) => ({ section, count: (current?.count ?? 0) + 1 }));
    };

    const review = () => {
        if (canReview) {
            setReviewing(true);
            return;
        }

        if (incomplete.name) {
            nameInputRef.current?.focus();
            return;
        }

        if (openSection && incomplete[openSection]) {
            revealSection(openSection);
            return;
        }

        if (incomplete.servers) {
            revealSection('servers');
            return;
        }

        if (incomplete.users) {
            revealSection('users');
        }
    };
    const [submitting, setSubmitting] = useState(false);

    const submit = async () => {
        setSubmitting(true);
        const saved = await onSubmit(model).catch(() => false);
        setSubmitting(false);
        setReviewing(false);

        if (saved) {
            modalProps.onClose();
        }
    };

    return (
        <>
            {reviewing && (
                <ReviewGatewayModal
                    open
                    onClose={() => setReviewing(false)}
                    isEditing={isEditing}
                    name={model.name ?? ''}
                    servers={chosenPlaces}
                    serverCount={serverCount}
                    access={summariseAccess(model)}
                    loading={submitting}
                    onBack={() => setReviewing(false)}
                    onConfirm={submit}
                />
            )}
            <SideDrawer {...modalProps} fullHeight size="large">
                <SideDrawer.Header
                    className="gateway-form-drawer-header px-6 py-5 border-bottom border-weak"
                    title={isEditing ? c('Title').t`Edit gateway` : c('Title').t`Create gateway`}
                />
                <SideDrawer.Content className="p-4">
                    <div className="flex flex-column flex-nowrap gap-4">
                        <div className="flex flex-column flex-nowrap gap-2">
                            <InputFieldStacked classname="bg-norm">
                                <InputFieldTwo
                                    ref={nameInputRef}
                                    unstyled
                                    data-focus-trap-fallback={isEditing ? undefined : true}
                                    inputClassName="rounded-none"
                                    assistContainerClassName="assist-container--no-min-height m-0"
                                    label={c('Label').t`Gateway name`}
                                    placeholder="DEV-VPN"
                                    value={model.name ?? ''}
                                    onValue={(value: string) => changeModel({ name: value.toUpperCase() })}
                                />
                            </InputFieldStacked>
                            {(model.name ?? '').length > 0 && <GatewayNameChecklist rules={nameRules} />}
                        </div>

                        <div className="flex flex-column flex-nowrap gap-3">
                            <GatewayFormSection
                                title={c('Label').t`Dedicated servers`}
                                summary={summariseServers(model)}
                                summaryWhileOpen
                                open={openSection === 'servers'}
                                onToggle={() => toggleSection('servers')}
                                reveal={reveal?.section === 'servers' ? reveal.count : undefined}
                            >
                                {deletedIpsLoading ? (
                                    <Loader />
                                ) : (
                                    <GatewayCountrySelection
                                        locations={locations}
                                        ownedCount={ownedCount}
                                        usedCount={usedCount}
                                        addedCount={addedCount}
                                        isDrawer
                                        heldQuantities={heldQuantities}
                                        deletedDedicatedIPs={deletedDedicatedIPs}
                                        countryOptions={countryOptions}
                                        model={model}
                                        onUpdateCheckedLocations={(checkedLocations) =>
                                            changeModel({ checkedLocations })
                                        }
                                        changeModel={changeModel}
                                    />
                                )}
                            </GatewayFormSection>

                            <GatewayFormSection
                                title={c('Label').t`Users`}
                                summary={summariseAccess(model)}
                                summaryWhileOpen
                                open={openSection === 'users'}
                                onToggle={() => toggleSection('users')}
                                reveal={reveal?.section === 'users' ? reveal.count : undefined}
                            >
                                <GatewayAccessSelection
                                    users={users}
                                    groups={groups}
                                    model={model}
                                    changeModel={changeModel}
                                />
                            </GatewayFormSection>
                        </div>
                    </div>
                </SideDrawer.Content>
                <SideDrawer.Footer className="p-4 border-top border-weak gap-2">
                    <Button color="weak" onClick={modalProps.onClose}>
                        {c('Action').t`Cancel`}
                    </Button>
                    <Button color="norm" onClick={review} title={reviewHint}>
                        {isEditing ? c('Action').t`Review changes` : c('Action').t`Review & create`}
                    </Button>
                </SideDrawer.Footer>
            </SideDrawer>
        </>
    );
};
