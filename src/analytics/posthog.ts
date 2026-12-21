// PostHog analytics — ported from astro-lane (src/components/posthog.astro).
//
// Same EU PostHog project as the main site, different service name.
// The async snippet (array.js) is loaded instead of bundling posthog-js,
// matching astro-lane. The publishable phc_ token is a Vite env var
// (VITE_POSTHOG_PROJECT_TOKEN); set the same value in Cloudflare Pages
// (Settings > Environment Variables > Production) — the production
// build on Cloudflare's main branch fails loudly if it is missing
// (see the guard in vite.config.ts).

type PostHogLogger = {
    info: (message: string, properties?: Record<string, unknown>) => void;
    warn: (message: string, properties?: Record<string, unknown>) => void;
    error: (message: string, properties?: Record<string, unknown>) => void;
};

type PostHogLike = {
    init: (apiKey: string, config: Record<string, unknown>) => void;
    capture: (event: string, properties?: Record<string, unknown>) => void;
    logger?: PostHogLogger;
};

declare global {
    interface Window {
        posthog?: PostHogLike;
    }
}

const METHODS =
    'init capture register register_once register_for_session unregister unregister_for_session getFeatureFlag getFeatureFlagResult isFeatureEnabled reloadFeatureFlags updateEarlyAccessFeatureEnrollment getEarlyAccessFeatures on onFeatureFlags onSessionId getSurveys getActiveMatchingSurveys renderSurvey canRenderSurvey getNextSurveyStep identify setPersonProperties group resetGroups setPersonPropertiesForFlags resetPersonPropertiesForFlags setGroupPropertiesForFlags resetGroupPropertiesForFlags reset get_distinct_id getGroups get_session_id get_session_replay_url alias set_config startSessionRecording stopSessionRecording sessionRecordingStarted captureException loadToolbar get_property getSessionProperty createPersonProfile opt_in_capturing opt_out_capturing has_opted_in_capturing has_opted_out_capturing clear_opt_in_out_capturing debug'
        .split(' ');

let initialized = false;

/**
 * Readable equivalent of the minified loader stub in astro-lane's
 * posthog.astro: installs a queueing `window.posthog` stub whose
 * `init` defines stub methods, queues the init call, and injects
 * the async array.js script. The real library replaces the stub
 * when it loads.
 */
function installSnippet() {
    // The stub is intentionally untyped during bootstrap, as in the
    // original snippet; `window.posthog` is typed via PostHogLike below.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    if (w.posthog?.__SV) return;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const stub: any = (w.posthog = w.posthog || []);
    stub._i = [];
    stub.people = stub.people || [];
    stub.init = (apiKey: string, config: { api_host: string }, name = 'posthog') => {
        for (const method of METHODS) {
            const parts = method.split('.');
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const target: any = parts.length === 2 ? (stub[parts[0]] ??= {}) : stub;
            const key = parts.length === 2 ? parts[1] : parts[0];
            target[key] = (...args: unknown[]) => {
                stub.push([key, ...args]);
            };
        }

        const script = document.createElement('script');
        script.type = 'text/javascript';
        script.crossOrigin = 'anonymous';
        script.async = true;
        script.src =
            config.api_host.replace('.i.posthog.com', '-assets.i.posthog.com') + '/static/array.js';
        const firstScript = document.getElementsByTagName('script')[0];
        firstScript.parentNode?.insertBefore(script, firstScript);

        stub._i.push([apiKey, config, name]);
    };
    stub.__SV = 1;
}

export function initPostHog(): boolean {
    if (initialized) return true;

    installSnippet();

    const apiKey = import.meta.env.VITE_POSTHOG_PROJECT_TOKEN;
    const apiHost = import.meta.env.VITE_POSTHOG_HOST;
    const isLocalHost =
        window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

    // Leave the client uninitialized when the token is missing instead of
    // passing an empty or placeholder key. Also stay out of local dev
    // entirely: initializing on localhost would send dev visits to the
    // production project.
    if (apiKey && apiKey.trim() && !isLocalHost) {
        window.posthog?.init(apiKey, {
            api_host: apiHost || 'https://eu.i.posthog.com',
            defaults: '2026-08-30',
            // Exception autocapture: hooks window.onerror and
            // unhandledrejection so uncaught errors reach PostHog error tracking.
            capture_exceptions: true,
            // Logs: only lines emitted through posthog.logger are sent;
            // console output is not captured.
            logs: {
                serviceName: 'book-stack-web',
                environment: import.meta.env.DEV ? 'development' : 'production',
            },
            loaded: (ph: PostHogLike) => {
                ph.logger?.info('page loaded', { page_path: window.location.pathname });
            },
        });
        initialized = true;
        return true;
    }

    if (isLocalHost) {
        console.debug('PostHog skipped on localhost (would send dev events to the production project)');
    } else {
        // Loud in production too, not dev-only: a missing token must never be silent.
        console.error(
            'VITE_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once VITE_POSTHOG_PROJECT_TOKEN is configured',
        );
    }
    return false;
}

/** No-op until initPostHog() has succeeded (e.g. on localhost). */
export function capture(event: string, properties?: Record<string, unknown>) {
    if (!initialized) return;
    window.posthog?.capture(event, properties);
}

/**
 * Send a purpose-written line to PostHog Logs via posthog.logger. Only lines
 * emitted through this helper are exported; console output is not captured.
 * No-op until initPostHog() has succeeded (e.g. on localhost).
 */
export function log(
    level: 'info' | 'warn' | 'error',
    message: string,
    properties?: Record<string, unknown>,
) {
    if (!initialized) return;
    try {
        window.posthog?.logger?.[level]?.(message, properties);
    } catch {
        // Logging must never break the app.
    }
}
