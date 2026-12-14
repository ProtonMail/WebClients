import { c, msgid } from 'ttag';

import { getTotalAdded } from '../../../../functions/gatewayHelpers';
import type { GatewayDto } from '../../../../types/Gateway';

const countSelectedServers = (model: Pick<GatewayDto, 'quantities' | 'unassignedIpQuantities'>) =>
    getTotalAdded(model.quantities) + getTotalAdded(model.unassignedIpQuantities);

export const summariseServers = (model: Pick<GatewayDto, 'quantities' | 'unassignedIpQuantities'>) => {
    const number = countSelectedServers(model);

    if (number === 0) {
        return c('Info').t`None selected`;
    }

    return c('Info').ngettext(msgid`${number} server`, `${number} servers`, number);
};
