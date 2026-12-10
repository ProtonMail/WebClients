import type { DomainLookup } from '../../lib/domains/domainStepModel';
import { getDomainStepModel, getZoneManagerFromProviderKey } from '../../lib/domains/domainStepModel';
import { ZoneManager } from '../../lib/domains/zoneManagers';
import type { Domain } from '../../lib/interfaces/Domain';
import { DKIM_STATE, DMARC_STATE, MX_STATE, SPF_STATE, VERIFY_STATE } from '../../lib/interfaces/Domain';

const domain = {
    VerifyState: VERIFY_STATE.VERIFY_STATE_GOOD,
    MxState: MX_STATE.MX_STATE_NO_US,
    SpfState: SPF_STATE.SPF_STATE_GOOD,
    DKIM: { State: DKIM_STATE.DKIM_STATE_WARNING, Config: [] },
    DmarcState: DMARC_STATE.DMARC_STATE_ONE,
} as unknown as Domain;

const lookup: DomainLookup = {
    Verify: ['protonmail-verification=abc'],
    Mx: ['10 mail.protonmail.ch', '20 mailsec.protonmail.ch'],
    Spf: [],
    Dmarc: null,
    Dkim: { protonmail: ['protonmail.domainkey.abc.domains.proton.ch'] },
    Registrar: { Key: 'godaddy', Name: 'GoDaddy' },
    ZoneManager: { Key: 'cloudflare', Name: 'Cloudflare' },
};

describe('getDomainStepModel', () => {
    it('falls back to the default state of each step when there is no domain', () => {
        const model = getDomainStepModel(undefined, undefined);

        expect(model.verify.state).toBe(VERIFY_STATE.VERIFY_STATE_DEFAULT);
        expect(model.mx.state).toBe(MX_STATE.MX_STATE_DEFAULT);
        expect(model.spf.state).toBe(SPF_STATE.SPF_STATE_DEFAULT);
        expect(model.dkim.state).toBe(DKIM_STATE.DKIM_STATE_DEFAULT);
        expect(model.dmarc.state).toBe(DMARC_STATE.DMARC_STATE_DEFAULT);
    });

    it('has no found values and no providers without a lookup', () => {
        expect(getDomainStepModel(domain, undefined)).toEqual({
            verify: { state: VERIFY_STATE.VERIFY_STATE_GOOD, found: null },
            mx: { state: MX_STATE.MX_STATE_NO_US, found: null },
            spf: { state: SPF_STATE.SPF_STATE_GOOD, found: null },
            dkim: { state: DKIM_STATE.DKIM_STATE_WARNING, found: null },
            dmarc: { state: DMARC_STATE.DMARC_STATE_ONE, found: null },
            registrar: null,
            zoneManager: null,
        });
    });

    it('puts each lookup value on its step, keeping checked-but-empty apart from not checked', () => {
        expect(getDomainStepModel(domain, lookup)).toEqual({
            verify: { state: VERIFY_STATE.VERIFY_STATE_GOOD, found: ['protonmail-verification=abc'] },
            mx: { state: MX_STATE.MX_STATE_NO_US, found: ['10 mail.protonmail.ch', '20 mailsec.protonmail.ch'] },
            spf: { state: SPF_STATE.SPF_STATE_GOOD, found: [] },
            dkim: {
                state: DKIM_STATE.DKIM_STATE_WARNING,
                found: { protonmail: ['protonmail.domainkey.abc.domains.proton.ch'] },
            },
            dmarc: { state: DMARC_STATE.DMARC_STATE_ONE, found: null },
            registrar: { Key: 'godaddy', Name: 'GoDaddy' },
            zoneManager: { Key: 'cloudflare', Name: 'Cloudflare' },
        });
    });
});

describe('getZoneManagerFromProviderKey', () => {
    it.each([
        ['amazon', ZoneManager.AMAZON_ROUTE_53],
        ['ovh', ZoneManager.OVH],
        ['unknown-host', undefined],
    ])('maps the provider key %s', (key, zoneManager) => {
        expect(getZoneManagerFromProviderKey(key)).toBe(zoneManager);
    });
});
