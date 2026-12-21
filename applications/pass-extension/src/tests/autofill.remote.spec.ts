// @vitest-environment jsdom
/** jsdom: happy-dom's CSS cascade detects other fields than a browser on the recorded pages (amazon, bitwarden, paypal) */
import { readPackageModelStorage } from '@proton/pass/utils/tests/fixtures/models';

import { defineFixtureJourneys } from './autofill-fixtures.journeys';
import { defineRecordedPageJourneys } from './autofill-recorded.journeys';
import { createModelWorker } from './model';

vi.mock('../app/worker/channel');

const worker = createModelWorker('control', (group) => readPackageModelStorage(group, '2026.12.1-rf'));

describe("Autofill on the autofill package's model, served as the control group's remote model", () => {
    defineFixtureJourneys(worker);
    defineRecordedPageJourneys(worker);
});
