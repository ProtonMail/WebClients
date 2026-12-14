import { useMemo, useState } from 'react';

import useApiResult from '@proton/components/hooks/useApiResult';
import { SERVER_FEATURES } from '@proton/shared/lib/constants';

import { queryDeletedDedicatedIPs } from '../../../../apis/gateway';
import { getInitialModel } from '../../../../functions/gatewayHelpers';
import type { DeletedDedicatedIp, GatewayDto, GatewayLocation } from '../../../../types/Gateway';
import { useGatewaysChartViewContext } from '../GatewaysChartViewContext';
import { getGatewayNameRules } from './name/gatewayNameRules';
import { serverDelta } from './servers/serverDelta';

const getCreateModel = (locations: readonly GatewayLocation[]): GatewayDto => {
    const model = getInitialModel(locations);

    return { ...model, features: model.features | SERVER_FEATURES.DOUBLE_RESTRICTION };
};

export const useGatewayForm = (otherGatewayNames: readonly string[]) => {
    const { locations } = useGatewaysChartViewContext();
    const { loading: deletedIpsLoading, result } = useApiResult<
        { DedicatedIps: DeletedDedicatedIp[] },
        typeof queryDeletedDedicatedIPs
    >(queryDeletedDedicatedIPs, []);
    const deletedDedicatedIPs = result?.DedicatedIps;

    const [model, setModel] = useState<GatewayDto>(() => getCreateModel(locations));
    const changeModel = (diff: Partial<GatewayDto>) => setModel((current) => ({ ...current, ...diff }));

    const nameRules = useMemo(
        () => getGatewayNameRules(model.name ?? '', otherGatewayNames),
        [model.name, otherGatewayNames]
    );

    const delta = useMemo(() => serverDelta(model.quantities), [model.quantities]);

    return {
        model,
        changeModel,
        nameRules,
        addedCount: delta.net,
        deletedDedicatedIPs,
        deletedIpsLoading,
    };
};
