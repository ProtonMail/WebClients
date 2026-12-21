import { isLumoNativeMobileApp } from './nativeMobileApp';

describe('isLumoNativeMobileApp', () => {
    it('is true inside the Lumo app web view', () => {
        expect(isLumoNativeMobileApp('Mozilla/5.0 (iPhone) ProtonLumo/2.1.1 (iOS 18.0; Apple iPhone17,1)')).toBe(true);
        expect(isLumoNativeMobileApp('Mozilla/5.0 (Linux; Android 15) ProtonLumo/2.1.0')).toBe(true);
    });

    it('is false in a browser', () => {
        expect(isLumoNativeMobileApp('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1.15')).toBe(false);
        expect(isLumoNativeMobileApp('ProtonLumo')).toBe(false);
    });
});
