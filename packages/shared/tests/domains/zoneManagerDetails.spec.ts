import { getZoneManagerDetails, getZoneManagerOptions } from '../../lib/domains/zoneManagerDetails';
import { ZoneManager } from '../../lib/domains/zoneManagers';

const DEEP_LINK_ZONE_MANAGERS = [ZoneManager.GODADDY, ZoneManager.NAMECHEAP, ZoneManager.OVH, ZoneManager.SQUARESPACE];

const getDnsConsoleUrl = (zoneManager: ZoneManager, domainName: string) =>
    getZoneManagerDetails(zoneManager).getDnsConsoleUrl(domainName);

describe('getDnsConsoleUrl', () => {
    it.each(DEEP_LINK_ZONE_MANAGERS)('links %s to the registrable domain', (zoneManager) => {
        const url = getDnsConsoleUrl(zoneManager, 'mail.example.co.uk');

        expect(url).toContain('/example.co.uk');
        expect(url).not.toContain('mail.');
    });

    it.each(DEEP_LINK_ZONE_MANAGERS)('encodes the domain in the %s link', (zoneManager) => {
        const url = getDnsConsoleUrl(zoneManager, 'mail.bücher.de');

        expect(url).toContain('/b%C3%BCcher.de');
        expect(url).not.toContain('bücher');
    });

    it.each([ZoneManager.CLOUDFLARE, ZoneManager.WIX])('links %s to the same page for every domain', (zoneManager) => {
        expect(getDnsConsoleUrl(zoneManager, 'a.com')).toBe(getDnsConsoleUrl(zoneManager, 'b.org'));
    });
});

describe('getZoneManagerOptions', () => {
    it('lists every zone manager once with its display name', () => {
        const options = getZoneManagerOptions();

        expect(options).toHaveLength(Object.values(ZoneManager).length);
        expect(options).toEqual(
            expect.arrayContaining(
                Object.values(ZoneManager).map((zoneManager) => {
                    return { zoneManager, name: getZoneManagerDetails(zoneManager).name };
                })
            )
        );
    });

    it('sorts the options by name', () => {
        const names = getZoneManagerOptions().map(({ name }) => {
            return name;
        });

        expect(names).toEqual(
            [...names].sort((a, b) => {
                return a.localeCompare(b);
            })
        );
    });
});
