import type { AppConfig } from '../app/core/config/app-config';

/**
 * Production: one build for every application, served at the address of its own API (its
 * stack, or a relay such as Vercel's `/api/*`): relative URL, same origin, no CORS.
 */
export const environment: AppConfig = {
  name: 'production',
  apiBaseUrl: '/api/v1',
  requestTimeoutMs: 30_000,
  uploadTimeoutMs: 120_000,
};
