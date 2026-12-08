import { TelemetryMailBYOEInboxCleanupEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { defineEvent } from '@proton/telemetry-tracker/lib/defineEvent';
import { allowed, number } from '@proton/telemetry-tracker/lib/dimensions';
import { tracker } from '@proton/telemetry-tracker/lib/tracker';

import { mailContext } from './context';

/**
 * How the cleanup window was left: `completed` when it closed itself after every ticked sender was done, `skip` for
 * Skip, `close` for the cross or Escape
 */
const CLEANUP_CLOSED_HOW = ['completed', 'skip', 'close'] as const;

export type BYOEInboxCleanupClosedHow = (typeof CLEANUP_CLOSED_HOW)[number];

/** What was ticked at the last press of "Unsubscribe": every sender, some of them, or nothing as it was never pressed */
const CLEANUP_SELECTION = ['all', 'some', 'none'] as const;

export type BYOEInboxCleanupSelection = (typeof CLEANUP_SELECTION)[number];

const YES_NO = ['yes', 'no'] as const;

const baseEvent = {
    target: 'telemetry',
    group: TelemetryMeasurementGroups.mailBYOEInboxCleanup,
} as const;

/** Filled by the tracker from `mailContext`, see there */
const plan = mailContext.dimension('plan');

const mailingListsSpotlightShown = defineEvent({
    ...baseEvent,
    event: TelemetryMailBYOEInboxCleanupEvents.mailingListsSpotlightShown,
    dimensions: { plan },
});

const mailingListsSpotlightClicked = defineEvent({
    ...baseEvent,
    event: TelemetryMailBYOEInboxCleanupEvents.mailingListsSpotlightClicked,
    dimensions: { plan },
});

const cleanupShown = defineEvent({
    ...baseEvent,
    event: TelemetryMailBYOEInboxCleanupEvents.cleanupShown,
    dimensions: { plan },
    values: { offered: number() },
});

const cleanupClosed = defineEvent({
    ...baseEvent,
    event: TelemetryMailBYOEInboxCleanupEvents.cleanupClosed,
    dimensions: {
        how: allowed(CLEANUP_CLOSED_HOW),
        selection: allowed(CLEANUP_SELECTION),
        archive: allowed(YES_NO),
        plan,
    },
    values: {
        offered: number(),
        unsubscribed: number(),
    },
});

const successShown = defineEvent({
    ...baseEvent,
    event: TelemetryMailBYOEInboxCleanupEvents.successShown,
    dimensions: { plan },
    values: { unsubscribed: number() },
});

const aliasSpotlightShown = defineEvent({
    ...baseEvent,
    event: TelemetryMailBYOEInboxCleanupEvents.aliasSpotlightShown,
    dimensions: { plan },
});

const aliasSpotlightClicked = defineEvent({
    ...baseEvent,
    event: TelemetryMailBYOEInboxCleanupEvents.aliasSpotlightClicked,
    dimensions: { plan },
});

const aliasCreated = defineEvent({
    ...baseEvent,
    event: TelemetryMailBYOEInboxCleanupEvents.aliasCreated,
    dimensions: { plan },
});

export const trackMailingListsSpotlightShown = () => {
    tracker.emit(mailingListsSpotlightShown);
};

/** The person opened Mailing lists while the spotlight showed, from its link or the Mailing lists item */
export const trackMailingListsSpotlightClicked = () => {
    tracker.emit(mailingListsSpotlightClicked);
};

export const trackCleanupShown = (offered: number) => {
    tracker.emit(cleanupShown, { values: { offered } });
};

export interface BYOEInboxCleanupClosed {
    how: BYOEInboxCleanupClosedHow;
    selection: BYOEInboxCleanupSelection;
    /** Whether "Move their past emails to Archive" was ticked at the last press, or when it closed if never pressed */
    archive: boolean;
    offered: number;
    /** Totals for the whole window, across every press */
    unsubscribed: number;
}

/** Sent once per window, however it closes */
export const trackCleanupClosed = ({ how, selection, archive, ...values }: BYOEInboxCleanupClosed) => {
    tracker.emit(cleanupClosed, { dimensions: { how, selection, archive: archive ? 'yes' : 'no' }, values });
};

/** With every sender unsubscribed in the window, across all presses */
export const trackSuccessShown = (unsubscribed: number) => {
    tracker.emit(successShown, { values: { unsubscribed } });
};

export const trackAliasSpotlightShown = () => {
    tracker.emit(aliasSpotlightShown);
};

/** The person opened Security center from the alias spotlight, with "Create an alias" or the button it points at */
export const trackAliasSpotlightClicked = () => {
    tracker.emit(aliasSpotlightClicked);
};

/** An alias created in Security center after the alias spotlight opened it, before Security center closes */
export const trackAliasCreated = () => {
    tracker.emit(aliasCreated);
};
