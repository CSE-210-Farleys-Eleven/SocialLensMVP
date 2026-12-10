import { mount } from './main';
import { createTestApp } from './shell/test-app';

// Browser-test entry (test.html). See shell/test-app.ts. Not part of the production build.
const app = createTestApp();
(window as unknown as { sociallensTest: typeof app }).sociallensTest = app;
mount(app);
