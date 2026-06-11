/**
 * Skip integration tests unless RUN_INTEGRATION_TESTS=true (CI or local with Docker DB).
 */
export const integrationEnabled = process.env.RUN_INTEGRATION_TESTS === 'true';
