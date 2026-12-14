import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import { SideDrawer } from '@proton/components/components/sideDrawer/SideDrawer';

export const GatewayEditDrawer = (modalProps: ModalStateProps) => (
    <SideDrawer {...modalProps} fullHeight size="large">
        <SideDrawer.Header className="px-6 py-5 border-bottom border-weak" title={c('Title').t`Edit gateway`} />
        <SideDrawer.Content className="p-4" />
        <SideDrawer.Footer className="p-4 border-top border-weak gap-2">
            <Button color="weak" onClick={modalProps.onClose}>
                {c('Action').t`Cancel`}
            </Button>
            <Button color="norm" disabled>
                {c('Action').t`Save`}
            </Button>
        </SideDrawer.Footer>
    </SideDrawer>
);
