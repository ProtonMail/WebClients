import { useMemo, useState } from 'react';

import { SERVER_FEATURES } from '@proton/shared/lib/constants';

import { getInitialModel } from '../../../../functions/gatewayHelpers';
import type { GatewayDto, GatewayLocation } from '../../../../types/Gateway';
import { useGatewaysChartViewContext } from '../GatewaysChartViewContext';
import { getGatewayNameRules } from './name/gatewayNameRules';

const getCreateModel = (locations: readonly GatewayLocation[]): GatewayDto => {
    const model = getInitialModel(locations);

    return { ...model, features: model.features | SERVER_FEATURES.DOUBLE_RESTRICTION };
};

export const useGatewayForm = (takenNames: readonly string[]) => {
    const { locations } = useGatewaysChartViewContext();
    const [model, setModel] = useState<GatewayDto>(() => getCreateModel(locations));
    const changeModel = (diff: Partial<GatewayDto>) => setModel((current) => ({ ...current, ...diff }));

    const nameRules = useMemo(() => getGatewayNameRules(model.name ?? '', takenNames), [model.name, takenNames]);

    return {
        model,
        changeModel,
        nameRules,
    };
};
