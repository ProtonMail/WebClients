import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

const PAGE = readFileSync(join(__dirname, "../../../assets/error-network.html"), "utf8");
const SCRIPT = PAGE.match(/<script type="module">([\s\S]*)<\/script>/)![1];
const BUTTON_TARGET = "https://mail.example.com";

type FetchOptions = { signal: AbortSignal };

const hangUntilAborted = (_url: string, { signal }: FetchOptions) => {
    return new Promise<{ ok: boolean }>((_resolve, reject) => {
        signal.addEventListener("abort", () => {
            reject(signal.reason);
        });
    });
};

// A random value of 0.5 leaves the cooldowns unchanged.
const openErrorPage = ({ random = 0.5 } = {}) => {
    const fetchMock = vi
        .fn<(url: string, options: FetchOptions) => Promise<{ ok: boolean }>>()
        .mockRejectedValue(new TypeError("Failed to fetch"));
    const warn = vi.fn();
    const location = { search: `?${new URLSearchParams({ buttonTarget: BUTTON_TARGET })}`, href: "" };
    const window = Object.assign(new EventTarget(), { location });
    const element = Object.assign(new EventTarget(), {
        style: { setProperty: vi.fn() },
        removeAttribute: vi.fn(),
        click: () => {
            element.dispatchEvent(new Event("click"));
        },
    });

    runInNewContext(SCRIPT, {
        document: {
            body: element,
            getElementById: () => {
                return element;
            },
        },
        window,
        location,
        fetch: fetchMock,
        console: { warn },
        // Fake timers don't cover AbortSignal.timeout, so back it with the mocked setTimeout.
        AbortSignal: {
            any: AbortSignal.any.bind(AbortSignal),
            timeout: (delay: number) => {
                const controller = new AbortController();
                setTimeout(() => {
                    controller.abort(new DOMException("Timed out", "TimeoutError"));
                }, delay);
                return controller.signal;
            },
        },
        AbortController,
        URLSearchParams,
        Date,
        Math: { min: Math.min, round: Math.round, random: () => random },
        setTimeout,
    });

    return {
        fetchMock,
        warn,
        location,
        goOnline: () => {
            window.dispatchEvent(new Event("online"));
        },
    };
};

const advanceSeconds = async (seconds: number) => {
    await vi.advanceTimersByTimeAsync(seconds * 1000);
};

describe("network error page retries", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("probes as soon as the network is back and reloads the app", async () => {
        const { fetchMock, goOnline, location, warn } = openErrorPage();
        await advanceSeconds(20);
        expect(fetchMock).toHaveBeenCalledTimes(3);
        expect(location.href).toBe("");

        fetchMock.mockResolvedValue({ ok: true });
        goOnline();
        await advanceSeconds(0);

        expect(fetchMock).toHaveBeenCalledTimes(4);
        expect(fetchMock).toHaveBeenLastCalledWith(BUTTON_TARGET, expect.anything());
        expect(location.href).toBe(BUTTON_TARGET);
        expect(warn).toHaveBeenLastCalledWith("Connection restored after 20s and 4 probes, reloading");
    });

    it("tries again when the reload does not replace the page", async () => {
        const { fetchMock, location } = openErrorPage();
        fetchMock.mockResolvedValue({ ok: true });
        await advanceSeconds(1);
        expect(location.href).toBe(BUTTON_TARGET);

        location.href = "";
        await advanceSeconds(59);
        expect(location.href).toBe("");
        await advanceSeconds(1);
        expect(location.href).toBe(BUTTON_TARGET);
    });

    it("restarts the cooldowns when the first probe after the online event fails", async () => {
        const { fetchMock, goOnline } = openErrorPage();
        await advanceSeconds(48);
        fetchMock.mockClear();

        goOnline();
        await advanceSeconds(0);
        expect(fetchMock).toHaveBeenCalledTimes(1);

        await advanceSeconds(1);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("keeps a single retry chain when the online event interrupts a probe", async () => {
        const { fetchMock, goOnline } = openErrorPage();
        fetchMock.mockImplementationOnce(hangUntilAborted);
        await advanceSeconds(1);
        expect(fetchMock).toHaveBeenCalledTimes(1);

        goOnline();
        await advanceSeconds(0);
        expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
        expect(fetchMock).toHaveBeenCalledTimes(2);

        // Once the cooldowns reach their maximum, a second chain would double the probes per minute.
        await advanceSeconds(120);
        fetchMock.mockClear();
        await advanceSeconds(180);
        expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it("retries every minute, then stops after two hours until the network is back", async () => {
        const { fetchMock, goOnline, location, warn } = openErrorPage();
        fetchMock.mockResolvedValue({ ok: false });
        await advanceSeconds(60 * 60);
        fetchMock.mockClear();

        await advanceSeconds(180);
        expect(fetchMock).toHaveBeenCalledTimes(3);

        await advanceSeconds(60 * 60);
        expect(warn).toHaveBeenLastCalledWith("Still unreachable, waiting for the network to come back online");
        fetchMock.mockClear();
        await advanceSeconds(60 * 60);
        expect(fetchMock).not.toHaveBeenCalled();

        goOnline();
        await advanceSeconds(1);
        expect(fetchMock).toHaveBeenCalledTimes(2);

        fetchMock.mockResolvedValue({ ok: true });
        await advanceSeconds(5);
        expect(location.href).toBe(BUTTON_TARGET);
    });

    it("spreads the probes of apps that opened the page together", async () => {
        const earliest = openErrorPage({ random: 0 });
        const latest = openErrorPage({ random: 1 });

        await advanceSeconds(0.79);
        expect(earliest.fetchMock).not.toHaveBeenCalled();
        await advanceSeconds(0.02);
        expect(earliest.fetchMock).toHaveBeenCalledTimes(1);

        await advanceSeconds(0.38);
        expect(latest.fetchMock).not.toHaveBeenCalled();
        await advanceSeconds(0.02);
        expect(latest.fetchMock).toHaveBeenCalledTimes(1);
    });

    it("gives up on a hanging probe and retries", async () => {
        const { fetchMock, location } = openErrorPage();
        fetchMock.mockImplementationOnce(hangUntilAborted).mockResolvedValueOnce({ ok: true });

        await advanceSeconds(1 + 30);
        expect(location.href).toBe("");

        await advanceSeconds(5);
        expect(location.href).toBe(BUTTON_TARGET);
    });
});
