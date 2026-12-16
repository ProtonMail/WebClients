import type { Gateway, GatewayLogical, GatewayServer } from '../../../types/Gateway';
import { isLogicalDeleted } from '../isLogicalDeleted';

export const getLogicalServerPairs = (
    gateway: Gateway
): {
    logical: GatewayLogical;
    server: GatewayServer;
}[] =>
    (gateway.Logicals ?? [])
        .filter((logical) => !isLogicalDeleted(logical))
        .flatMap((logical) => (logical.Servers ?? []).map((server) => ({ logical, server })));
