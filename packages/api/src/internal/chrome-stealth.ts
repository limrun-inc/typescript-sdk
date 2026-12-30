import { LimrunError } from '../core/error';

/** What a computer at home in each country the residential proxy offers reports to websites. */
const HOMES: Record<string, { timezone: string; locale: string }> = {
  US: { timezone: 'America/New_York', locale: 'en-US' },
  DE: { timezone: 'Europe/Berlin', locale: 'de-DE' },
  NL: { timezone: 'Europe/Amsterdam', locale: 'nl-NL' },
  FI: { timezone: 'Europe/Helsinki', locale: 'fi-FI' },
  SG: { timezone: 'Asia/Singapore', locale: 'en-SG' },
};

/**
 * Turns `spec.stealth` into the settings it stands for. The exit country is always named, because
 * the time zone and locale have to match it, and the one a region would pick is not known here.
 */
export function withStealth<
  P extends {
    spec?: {
      stealth?: boolean;
      residentialProxy?: boolean;
      proxyCountry?: string;
      hideAutomation?: boolean;
      timezone?: string;
      locale?: string;
      proxy?: string;
      tunnel?: string;
    };
  },
>(params: P): P {
  if (!params.spec || !('stealth' in params.spec)) return params;
  const { stealth, ...spec } = params.spec;
  if (!stealth) return { ...params, spec };
  if (spec.proxy !== undefined || spec.tunnel !== undefined) {
    throw new LimrunError(
      'spec.stealth uses the residential proxy, so it cannot be combined with spec.proxy or spec.tunnel.',
    );
  }
  const proxyCountry = spec.proxyCountry ?? 'US';
  const timezone = spec.timezone ?? HOMES[proxyCountry]?.timezone;
  const locale = spec.locale ?? HOMES[proxyCountry]?.locale;
  if (!timezone || !locale) {
    throw new LimrunError(
      `spec.stealth knows no time zone and locale for ${proxyCountry}: set spec.timezone and spec.locale, ` +
        `or use one of ${Object.keys(HOMES).join(', ')} as spec.proxyCountry.`,
    );
  }
  return {
    ...params,
    spec: {
      ...spec,
      residentialProxy: true,
      proxyCountry,
      hideAutomation: spec.hideAutomation ?? true,
      timezone,
      locale,
    },
  };
}
