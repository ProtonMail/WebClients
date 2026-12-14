import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import InputFieldStacked from '@proton/components/components/inputFieldStacked/InputFieldStacked';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import { SideDrawer } from '@proton/components/components/sideDrawer/SideDrawer';
import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';

import { GatewayNameChecklist } from './name/GatewayNameChecklist';
import { useGatewayForm } from './useGatewayForm';

interface Props extends ModalStateProps {
    takenNames: readonly string[];
}

export const GatewayFormDrawer = ({ takenNames, ...modalProps }: Props) => {
    const { model, changeModel, nameRules } = useGatewayForm(takenNames);

    return (
        <SideDrawer {...modalProps} fullHeight size="large">
            <SideDrawer.Header className="px-6 py-5 border-bottom border-weak" title={c('Title').t`Create gateway`} />
            <SideDrawer.Content className="p-4">
                <div className="flex flex-column flex-nowrap gap-4">
                    <div className="flex flex-column flex-nowrap gap-2">
                        <InputFieldStacked>
                            <InputFieldTwo
                                unstyled
                                data-focus-trap-fallback={true}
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
                </div>
            </SideDrawer.Content>
            <SideDrawer.Footer className="p-4 border-top border-weak gap-2">
                <Button color="weak" onClick={modalProps.onClose}>
                    {c('Action').t`Cancel`}
                </Button>
                <Button color="norm" disabled>
                    {c('Action').t`Review & create`}
                </Button>
            </SideDrawer.Footer>
        </SideDrawer>
    );
};
