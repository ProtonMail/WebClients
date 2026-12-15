import { TelemetryMailPostQuantumSpotlightEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { defineEvent } from '@proton/telemetry-tracker/lib/defineEvent';
import { tracker } from '@proton/telemetry-tracker/lib/tracker';

import { mailContext } from './context';

const baseEvent = {
    target: 'telemetry',
    group: TelemetryMeasurementGroups.mailPostQuantumSpotlight,
} as const;

/** Filled by the tracker from `mailContext`, see there */
const plan = mailContext.dimension('plan');

const spotlightShown = defineEvent({
    ...baseEvent,
    event: TelemetryMailPostQuantumSpotlightEvents.spotlightShown,
    dimensions: { plan },
});

const enableClicked = defineEvent({
    ...baseEvent,
    event: TelemetryMailPostQuantumSpotlightEvents.enableClicked,
    dimensions: { plan },
});

const dismissed = defineEvent({
    ...baseEvent,
    event: TelemetryMailPostQuantumSpotlightEvents.dismissed,
    dimensions: { plan },
});

/** Once per page visit: not again when the card comes back after a new message or a side panel closes */
export const trackPostQuantumSpotlightShown = () => {
    tracker.emit(spotlightShown);
};

/** "Enable", which opens the opt-in modal; whether the person then finishes turning it on is not tracked */
export const trackPostQuantumSpotlightEnableClicked = () => {
    tracker.emit(enableClicked);
};

/** The close button */
export const trackPostQuantumSpotlightDismissed = () => {
    tracker.emit(dismissed);
};
