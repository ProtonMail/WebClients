import { c } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { Vr } from '@proton/atoms/Vr/Vr';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import { IcClock } from '@proton/icons/icons/IcClock';
import { TelemetryMailEvents } from '@proton/shared/lib/api/telemetry';

import useSnooze from '../../../../hooks/actions/useSnooze';
import { useSelectAll } from '../../../../hooks/useSelectAll';
import { selectLabelID } from '../../../../store/elements/elementsSelectors';
import { useMailSelector } from '../../../../store/hooks';
import type { DropdownRenderProps } from '../../../toolbar/ToolbarDropdown';
import ToolbarDropdown from '../../../toolbar/ToolbarDropdown';
import SnoozeUpsellModal from '../components/SnoozeUpsellModal';
import { sendSnoozeReport } from '../helpers/snoozeTelemetry';
import SnoozeToolbarDropdownStepWrapper, {
    SnoozeToolbarDropdownStepWrapperProps,
} from './SnoozeToolbarDropdownStepWrapper';

interface Props {
    selectedIDs: string[];
}

const SnoozeToolbarDropdown = ({ selectedIDs }: Props) => {
    const api = useApi();
    const labelID = useMailSelector(selectLabelID);

    const { canSnooze, canUnsnooze } = useSnooze();
    const { selectAll } = useSelectAll({ labelID });

    const [upsellModalProps, handleUpsellModalDisplay, renderUpsellModal] = useModalState();

    if (!selectedIDs.length || (!canSnooze && !canUnsnooze)) {
        return null;
    }

    return (
        <>
            <Vr />
            <ToolbarDropdown
                clickCallback={() => {
                    void sendSnoozeReport(api, {
                        event: TelemetryMailEvents.snooze_open_dropdown,
                        dimensions: { snooze_open_dropdown: 'toolbar' },
                    });
                }}
                disabled={!selectedIDs || !selectedIDs.length || selectAll}
                content={<IcClock className="toolbar-icon flex" alt={c('Title').t`Snooze`} />}
                title={c('Title').t`Snooze`}
                data-testid="toolbar:snooze"
                hasCaret={false}
                autoClose={false}
            >
                {{
                    contentProps: SnoozeToolbarDropdownStepWrapperProps,
                    render: ({ onClose, onLock }: DropdownRenderProps) => (
                        <>
                            <SnoozeToolbarDropdownStepWrapper
                                onClose={onClose}
                                onLock={onLock}
                                selectedIDs={selectedIDs}
                                displayUpsellModal={() => handleUpsellModalDisplay(true)}
                            />
                        </>
                    ),
                }}
            </ToolbarDropdown>
            {renderUpsellModal && <SnoozeUpsellModal {...upsellModalProps} />}
        </>
    );
};

export default SnoozeToolbarDropdown;
