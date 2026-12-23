import type { MessageEvent } from '@proton/mail-message/models/event';
import type { MailMessageDeliveryDelay } from '@proton/metrics/types/web_mail_message_delivery_delay_histogram_v1.schema';
import { EVENT_ACTIONS } from '@proton/shared/lib/constants';
import type { EventLoopTrigger } from '@proton/shared/lib/eventManager/eventLoopParams';
import type { EventNotifierTransport } from '@proton/shared/lib/eventNotifier/interface';
import { isImported, isReceived } from '@proton/shared/lib/mail/messages';

export type MessageDeliveryDelayLabels = MailMessageDeliveryDelay['Labels'];

/**
 * Messages older than this when discovered are not measured: they come from a catch-up the
 * visibility and network signals missed (a computer waking up from sleep for example) rather than
 * from the delivery pipeline. Above the last bucket of the histogram.
 */
export const MAX_DELIVERY_DELAY_MS = 30 * 60 * 1000;

/**
 * Both the message time and the server clock estimate are truncated to the second, so a delay can
 * come out slightly negative. Beyond this tolerance, the clock estimate is considered off.
 */
const NEGATIVE_DELAY_TOLERANCE_MS = 2000;

/** A tab hidden for longer than this is caught up on its next pull rather than discovering messages live. */
export const LONG_HIDDEN_DURATION_MS = 5 * 60 * 1000;

/**
 * Hardcoded and decided per batch of events, like the other sampled metrics (`eventLoopMetrics`,
 * `webvitals`). One rate for every user, whatever the `notifier` value, so counts and
 * distributions of the cohorts are directly comparable without weighting, and the volume follows
 * the traffic rather than the PingOMatic rollout.
 */
const SAMPLING_PERCENT = 10;

export const shouldSampleDeliveries = (random: () => number = Math.random): boolean => {
    return random() * 100 < SAMPLING_PERCENT;
};

const TRIGGER_LABELS: Record<EventLoopTrigger, MessageDeliveryDelayLabels['trigger']> = {
    Connect: 'connect',
    Ping: 'ping',
    Timer: 'timer',
    User: 'user',
    Code: 'code',
};

export const getTriggerLabel = (trigger: EventLoopTrigger): MessageDeliveryDelayLabels['trigger'] => {
    return TRIGGER_LABELS[trigger];
};

/**
 * State of the event notifier when the events were pulled: `off` when PingOMatic is disabled for
 * the user, `disconnected` when it is enabled but no ping can be received (connecting, reconnecting
 * or given up, polling being the fallback), else the transport of the live connection.
 */
export const getNotifierLabel = (
    isPingOMaticEnabled: boolean,
    activeTransport: EventNotifierTransport | undefined
): MessageDeliveryDelayLabels['notifier'] => {
    if (!isPingOMaticEnabled) {
        return 'off';
    }

    return activeTransport ?? 'disconnected';
};

/**
 * Reception times, in ms, of the messages the event created that were received from the outside.
 * `Time` of a received message is set by the backend when it ingests it. Sent messages, drafts and
 * imports carry other times.
 */
export const getReceivedMessageTimes = (messageEvents: MessageEvent[] | undefined): number[] => {
    if (!Array.isArray(messageEvents)) {
        return [];
    }

    return messageEvents.reduce<number[]>((acc, { Action, Message }) => {
        if (Action !== EVENT_ACTIONS.CREATE || !Message?.Time) {
            return acc;
        }

        if (!isReceived(Message) || isImported(Message)) {
            return acc;
        }

        acc.push(Message.Time * 1000);
        return acc;
    }, []);
};

/**
 * Delay in seconds between the reception of a message and its discovery, both on the server clock,
 * or undefined when it shouldn't be measured.
 */
export const getDeliveryDelaySeconds = (receivedAt: number, discoveredAt: number): number | undefined => {
    const delay = discoveredAt - receivedAt;

    if (delay < -NEGATIVE_DELAY_TOLERANCE_MS || delay > MAX_DELIVERY_DELAY_MS) {
        return undefined;
    }

    return Math.max(0, delay) / 1000;
};

/**
 * Tells whether the events of a pull were discovered by a client that was already up to date, as
 * opposed to the initial load or a catch-up after the tab was hidden for long, offline or frozen.
 */
export class LivePullDetector {
    private hasPulled = false;

    private isCatchingUp = false;

    private hiddenSince: number | undefined;

    constructor(private readonly now: () => number = Date.now) {}

    onHidden() {
        this.hiddenSince = this.now();
    }

    onVisible() {
        if (this.hiddenSince !== undefined && this.now() - this.hiddenSince >= LONG_HIDDEN_DURATION_MS) {
            this.isCatchingUp = true;
        }
        this.hiddenSince = undefined;
    }

    /** The network came back or the page was resumed after being frozen. */
    onResumed() {
        this.isCatchingUp = true;
    }

    /**
     * To call once per batch of events. A catch-up lasts until the event loop has no more events
     * to fetch.
     */
    isLivePull(hasMore: boolean): boolean {
        const isLive = this.hasPulled && !this.isCatchingUp;

        if (!this.hasPulled || this.isCatchingUp) {
            this.isCatchingUp = hasMore;
        }

        this.hasPulled = true;

        return isLive;
    }
}
