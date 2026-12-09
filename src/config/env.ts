export interface PublicEnvConfig {
  appEnv: string;
  isProduction: boolean;
  peyPublicEnabled: boolean;
}

/**
 * Reads strictly non-secret frontend environment flags.
 * Private Pey API credentials must NEVER be added to VITE_* variables or client code.
 */
export const PUBLIC_ENV: PublicEnvConfig = {
  appEnv:
    import.meta.env.VITE_APP_ENV ??
    (import.meta.env.PROD ? 'production' : 'development'),
  isProduction: Boolean(import.meta.env.PROD),
  peyPublicEnabled: import.meta.env.VITE_PEY_PUBLIC_ENABLED === 'true',
};
