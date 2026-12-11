import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import { SideDrawer } from '@proton/components/components/sideDrawer/SideDrawer';

import './GatewayDrawer.scss';

export const GatewayCreateDrawer = (modalProps: ModalStateProps) => (
    <SideDrawer {...modalProps} fullHeight size="large">
        <SideDrawer.Header className="p-4 border-bottom border-weak" title={c('Title').t`Create gateway`} />
        <SideDrawer.Content className="p-4" />
        <SideDrawer.Footer className="gateway-drawer-footer p-4 border-top border-weak gap-2">
            <Button color="weak" onClick={modalProps.onClose}>
                {c('Action').t`Cancel`}
            </Button>
            <Button color="norm" disabled>
                {c('Action').t`Create`}
            </Button>
        </SideDrawer.Footer>
    </SideDrawer>
);
