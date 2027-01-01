import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 8860);
const baseURL = `http://127.0.0.1:${port}`;

// Env beats `.env` in Laravel: a throwaway SQLite file and nothing that reaches a real
// service. tests/e2e/serve.mjs resets the file and seeds it (E2ESeeder).
const appEnv = {
    E2E_PORT: String(port),
    APP_ENV: 'e2e',
    APP_NAME: 'Stint',
    APP_DEBUG: 'true',
    APP_URL: baseURL,
    DB_CONNECTION: 'sqlite',
    DB_DATABASE:
        process.env.E2E_DB ?? join(tmpdir(), 'stint-e2e', `e2e-${port}.sqlite`),
    DB_URL: '',
    CACHE_STORE: 'database',
    QUEUE_CONNECTION: 'sync',
    SESSION_DRIVER: 'file',
    MAIL_MAILER: 'array',
    LOG_CHANNEL: 'single',
    INERTIA_SSR_ENABLED: 'false',
    REGISTRATION_OPEN: 'false',
    DATA_PER_MINUTE: '3000',
};

export default defineConfig({
    testDir: 'tests/e2e',
    outputDir: 'test-results',
    // One account and one running stint at a time, so one test at a time.
    fullyParallel: false,
    workers: 1,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
    use: {
        baseURL,
        // The whole browser, not the headless shell: that one crashes on
        // SpeechRecognition.available(), which the timer page asks.
        channel: 'chromium',
        locale: 'en-GB',
        timezoneId: 'Europe/London',
        testIdAttribute: 'data-test',
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
    },
    projects: [
        // Logs in once: Fortify allows five log-ins a minute per account.
        { name: 'log in', testMatch: 'auth.setup.ts' },
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'] },
            dependencies: ['log in'],
        },
    ],
    webServer: {
        command: 'node tests/e2e/serve.mjs',
        url: `${baseURL}/up`,
        timeout: 120_000,
        reuseExistingServer: false,
        env: appEnv,
    },
});
