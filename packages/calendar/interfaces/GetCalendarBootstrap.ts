import type { CacheType } from '@proton/redux-utilities/interface';
import type { CalendarBootstrap } from '@proton/shared/lib/interfaces/calendar/Calendar';

export type GetCalendarBootstrap = (id: string, cache?: CacheType) => Promise<CalendarBootstrap>;
