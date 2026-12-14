import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';

import { useGatewaysChartViewContext } from './GatewaysChartViewContext';
import { GatewayFormDrawer } from './form/GatewayFormDrawer';

export const GatewayCreateDrawer = (modalProps: ModalStateProps) => {
    const { gatewayNames } = useGatewaysChartViewContext();

    return <GatewayFormDrawer otherGatewayNames={gatewayNames} {...modalProps} />;
};
