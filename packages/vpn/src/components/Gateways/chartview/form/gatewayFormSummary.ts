import { c, msgid } from 'ttag';

import { SERVER_FEATURES } from '@proton/shared/lib/constants';

import { getTotalAdded } from '../../../../functions/gatewayHelpers';
import type { GatewayDto } from '../../../../types/Gateway';

const countGroups = (count: number) =>
    /* translator: number of groups, also used inside "${groupPart} and ${userPart} selected", e.g. "2 groups" */
    c('Info').ngettext(msgid`${count} group`, `${count} groups`, count);

const countUsers = (count: number) =>
    /* translator: number of users, also used inside "${groupPart} and ${userPart} selected", e.g. "3 users" */
    c('Info').ngettext(msgid`${count} user`, `${count} users`, count);

export const countSelectedServers = (model: Pick<GatewayDto, 'quantities' | 'unassignedIpQuantities'>) =>
    getTotalAdded(model.quantities) + getTotalAdded(model.unassignedIpQuantities);

export const summariseServers = (model: Pick<GatewayDto, 'quantities' | 'unassignedIpQuantities'>) => {
    const number = countSelectedServers(model);

    if (number === 0) {
        return c('Info').t`None selected`;
    }

    return c('Info').ngettext(msgid`${number} server`, `${number} servers`, number);
};

export const summariseAccess = (model: Pick<GatewayDto, 'features' | 'userIds' | 'groupIds'>) => {
    if ((model.features & SERVER_FEATURES.DOUBLE_RESTRICTION) === 0) {
        /* translator: everyone in the organization can reach the gateway */
        return c('Info').t`All users selected`;
    }

    const groupCount = model.groupIds?.length ?? 0;
    const userCount = model.userIds?.length ?? 0;

    if (groupCount === 0 && userCount === 0) {
        return c('Info').t`No users or groups selected`;
    }

    if (groupCount === 0) {
        return c('Info').ngettext(msgid`${userCount} user selected`, `${userCount} users selected`, userCount);
    }

    if (userCount === 0) {
        return c('Info').ngettext(msgid`${groupCount} group selected`, `${groupCount} groups selected`, groupCount);
    }

    const groupPart = countGroups(groupCount);
    const userPart = countUsers(userCount);
    const totalCount = groupCount + userCount;

    /* translator: a gateway's access list, e.g. "2 groups and 3 users selected"; the plural follows the total number of groups and users */
    return c('Info').ngettext(
        msgid`${groupPart} and ${userPart} selected`,
        `${groupPart} and ${userPart} selected`,
        totalCount
    );
};
