vi.mock("../../package.json", () => ({ default: { name: "proton-inbox-desktop", version: "1.2.3" } }));

import { getSentryDist, getSentryRelease } from "./sentryRelease";

describe("getSentryRelease", () => {
    it("marks packaged and unpackaged builds", () => {
        expect(getSentryRelease(true)).toBe("proton-inbox-desktop@1.2.3+packaged");
        expect(getSentryRelease(false)).toBe("proton-inbox-desktop@1.2.3+unpackaged");
    });
});

describe("getSentryDist", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it.each([
        { idaTag: undefined, isSnap: undefined, expected: undefined },
        { idaTag: "NOIDA", isSnap: undefined, expected: undefined },
        { idaTag: "NOIDA", isSnap: "1", expected: undefined },
        { idaTag: "ida-123", isSnap: undefined, expected: `ida-123-${process.platform}` },
        { idaTag: "ida-123", isSnap: "1", expected: `ida-123-${process.platform}-snap` },
    ])("returns $expected for IDA_TAG=$idaTag and IS_SNAP=$isSnap", ({ idaTag, isSnap, expected }) => {
        vi.stubEnv("IDA_TAG", idaTag);
        vi.stubEnv("IS_SNAP", isSnap);

        expect(getSentryDist()).toBe(expected);
    });
});
