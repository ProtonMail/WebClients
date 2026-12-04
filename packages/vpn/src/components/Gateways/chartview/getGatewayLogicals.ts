import type { Gateway, GatewayLogical } from '../../../types/Gateway';
import { isLogicalDeleted } from '../isLogicalDeleted';

/**
 * Reads a gateway's logicals the same way the table view does.
 *
 * - `main`: the logical the gateway's access is read from
 * - `provisioningCount`: logicals neither deleted nor provisioned yet
 */
export const getGatewayLogicals = (gateway: Gateway) => {
    const all = gateway.Logicals || [];
    const live = all.filter((logical) => !isLogicalDeleted(logical));
    const provisioned = live.filter((logical) => logical.Servers?.length);
    const main: GatewayLogical = provisioned.find((logical) => logical.Visible) || provisioned[0] || all[0];

    return {
        main,
        provisioningCount: live.length - provisioned.length,
    };
};
