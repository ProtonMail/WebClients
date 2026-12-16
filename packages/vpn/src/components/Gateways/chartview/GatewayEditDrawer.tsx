import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';

import type { Gateway } from '../../../types/Gateway';
import { useGatewaysChartViewContext } from './GatewaysChartViewContext';
import { GatewayFormDrawer } from './form/GatewayFormDrawer';

interface Props extends ModalStateProps {
    gateway: Gateway;
}

export const GatewayEditDrawer = ({ gateway, ...modalProps }: Props) => {
    const { gatewayNames, editGateway } = useGatewaysChartViewContext();

    return (
        <GatewayFormDrawer
            gateway={gateway}
            otherGatewayNames={gatewayNames.filter((name) => name !== gateway.Name)}
            onSubmit={(model) => editGateway(gateway, model)}
            {...modalProps}
        />
    );
};
