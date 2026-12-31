import type { MissedRunPolicy } from '@proton/lumo-api-client/core/desktop-schedules';

import type { IconName } from '../../components/LumoIcon/LumoIcon';
import type { RecurrenceRule } from '../../components/RecurrenceRuleFieldset/types';

/** A connector that can be used during a run. */
export interface ScheduleConnector {
    /** The unique identifier for the connector. */
    id: string;
    /** The label to display for the connector. */
    label: string;
    /** The icon URL returned by the Desktop bridge, when available. */
    icon?: string;
    /** Only explicitly read-only tools are allowed. Missing preserves legacy read/write access. */
    readOnly?: boolean;
}

/** The details of a scheduled task. */
export interface ScheduleDetails {
    /** Name for the scheduled task. */
    name: string;
    /** Prompt Lumo executes on every run for the scheduled task. */
    instructions: string;
    /** Schedule timing: once or repeating, wall-clock hour/minute, timezone, plus weekday or month-day picks. */
    recurrenceRule: RecurrenceRule;
    /** Editor choice stored on the schedule definition. Omit to preserve it on unrelated edits. */
    missedRunPolicy?: MissedRunPolicy;
    /** Allowlisted connectors that can be used during a run. */
    connectors: ScheduleConnector[];
    /** Skill IDs, or bundle-ID/sub-skill-path references. Display data and instructions come from the skills store. */
    skillIdsOrSubSkillRefs?: string[];
    /** When true, allowed connectors run without confirmation; when false, Lumo pauses before each Ask tool. */
    autoApprove: boolean;
    /** When true, show a notification after a run completes successfully. */
    notifyOnComplete: boolean;
}

/** A template for a scheduled task. */
export interface ScheduleTemplate extends Omit<ScheduleDetails, 'autoApprove' | 'notifyOnComplete'> {
    /** A short description of the schedule template. */
    description: string;
    /** The icon to display for the schedule in the schedule template list. */
    icon: IconName;
}
