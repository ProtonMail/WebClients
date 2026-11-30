import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { getSessionVerificationStatus } from '@proton/shared/lib/api/verify';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import type { Api } from '@proton/shared/lib/interfaces/Api';

// About 100 polls over the 30-minute lifetime of a held session, instead of 720 at a fixed 2.5 s.
const getPollInterval = (elapsedMs: number) => {
    if (elapsedMs < 30_000) {
        return 2500;
    }
    if (elapsedMs < 120_000) {
        return 5000;
    }
    if (elapsedMs < 300_000) {
        return 10_000;
    }
    return 30_000;
};

interface Options {
    api: Api;
    uid: string;
    onApproved: () => void;
    onRefused: (error: unknown) => void;
}

export class SessionVerificationStatusPoller {
    private readonly options: Options;

    private active = false;

    private runs = 0;

    private timer: ReturnType<typeof setTimeout> | undefined;

    constructor(options: Options) {
        this.options = options;
    }

    start() {
        const run = ++this.runs;
        const startedAt = Date.now();
        this.active = true;

        const poll = async () => {
            try {
                if (!(await this.check())) {
                    return;
                }
            } catch {
                // A refusal has already stopped the poller, anything else is transient.
            }
            if (this.active && run === this.runs) {
                this.timer = setTimeout(poll, getPollInterval(Date.now() - startedAt));
            }
        };

        void poll();
    }

    stop() {
        this.active = false;
        clearTimeout(this.timer);
    }

    // Resolves to whether the sign-in is still pending. Only an approved sign-in answers 200.
    async check() {
        const { api, uid, onApproved, onRefused } = this.options;
        try {
            await api({ ...getSessionVerificationStatus(uid), silence: true });
        } catch (error) {
            const { code } = getApiError(error);
            if (code === API_CUSTOM_ERROR_CODES.SESSION_VERIFICATION_PENDING) {
                return true;
            }
            if (code === API_CUSTOM_ERROR_CODES.SESSION_VERIFICATION_EXPIRED) {
                this.finish(() => onRefused(error));
            }
            throw error;
        }
        this.finish(onApproved);
        return false;
    }

    private finish(callback: () => void) {
        if (this.active) {
            this.stop();
            callback();
        }
    }
}
