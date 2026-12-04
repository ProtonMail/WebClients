export const maxSecurityKeyNameLength = 128;
// Older macOS and iOS (used by Safari, and by Firefox on macOS) send all keys to the security key in one request, which fails past about this many: https://bugs.webkit.org/show_bug.cgi?id=220415
export const maxReliableSecurityKeyLength = 4;
