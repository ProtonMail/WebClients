import { useState } from 'react';

import { BYOE_CLAIM_PROTON_ADDRESS_SOURCE } from '@proton/byoe/src/constants';
import { trackAccountImportClaimProtonAddressClicked } from '@proton/byoe/src/telemetry/claimProtonAddress';
import { APPS, APPS_CONFIGURATION } from '@proton/shared/lib/constants';
import { getIsBYOEAddress } from '@proton/shared/lib/helpers/address';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import Content from '../layout/Content';
import Header from '../layout/Header';
import GenerateAddressContent, {
    type GenerateAddressSubmitPayload,
    getGenerateAddressTitle,
} from './GenerateAddressContent';
import type { AddressGeneration } from './addressGeneration';

interface Props {
    onBack?: () => void;
    onSubmit: (payload: GenerateAddressSubmitPayload) => void;
    /** The address is being created. */
    loading: boolean;
    toAppName: string;
    api: Api;
    data: AddressGeneration;
}

const GenerateAddressStep = ({ onBack, onSubmit, loading, toAppName, api, data }: Props) => {
    const [editing, setEditing] = useState(false);

    return (
        <>
            <Header
                title={getGenerateAddressTitle()}
                onBack={() => {
                    if (editing && data.claimableAddress) {
                        return setEditing(false);
                    }
                    return onBack?.();
                }}
            />
            <Content>
                <GenerateAddressContent
                    api={api}
                    toAppName={toAppName}
                    data={data}
                    loading={loading}
                    editing={editing}
                    onEdit={() => setEditing(true)}
                    onSubmit={(payload) => {
                        const openCalendar = toAppName === APPS_CONFIGURATION[APPS.PROTONCALENDAR].name;
                        if (openCalendar && data.externalEmailAddress && getIsBYOEAddress(data.externalEmailAddress)) {
                            trackAccountImportClaimProtonAddressClicked(
                                BYOE_CLAIM_PROTON_ADDRESS_SOURCE.OPEN_CALENDAR_APP
                            );
                        }
                        onSubmit(payload);
                    }}
                />
            </Content>
        </>
    );
};

export default GenerateAddressStep;
