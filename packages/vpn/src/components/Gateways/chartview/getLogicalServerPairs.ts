import type { Gateway, GatewayLogical, GatewayServer } from '../../../types/Gateway';

export const getLogicalServerPairs = (
    gateway: Gateway
): {
    logical: GatewayLogical;
    server: GatewayServer;
}[] => (gateway.Logicals ?? []).flatMap((logical) => (logical.Servers ?? []).map((server) => ({ logical, server })));
