import { LimrunError } from '../core/error';

/** What a create names in `spec.proxy` to ask for the residential proxy Limrun runs. */
const RESIDENTIAL_PROXY = 'limrun/residential';

/**
 * Turns `spec.residentialProxy` and `spec.proxyCountry` into the proxy value the API takes:
 * `limrun/residential`, or `limrun/residential/DE` with an exit country. An API that predates
 * either would ignore an unknown field, and start an instance that leaves directly or exits in
 * another country; it refuses these values, which are no valid proxy names.
 */
export function withResidentialProxy<
  P extends {
    spec?: { residentialProxy?: boolean; proxyCountry?: string; proxy?: string; tunnel?: string };
  },
>(params: P): P {
  if (!params.spec || !('residentialProxy' in params.spec || 'proxyCountry' in params.spec)) return params;
  const { residentialProxy, proxyCountry, ...spec } = params.spec;
  if (!residentialProxy) {
    if (proxyCountry !== undefined) {
      throw new LimrunError('spec.proxyCountry applies to spec.residentialProxy only.');
    }
    return { ...params, spec };
  }
  if (spec.proxy !== undefined || spec.tunnel !== undefined) {
    throw new LimrunError('spec.residentialProxy cannot be combined with spec.proxy or spec.tunnel.');
  }
  if (proxyCountry !== undefined && !/^[A-Z]{2}$/.test(proxyCountry)) {
    throw new LimrunError('spec.proxyCountry is an uppercase two-letter country code, such as DE.');
  }
  const proxy = proxyCountry ? `${RESIDENTIAL_PROXY}/${proxyCountry}` : RESIDENTIAL_PROXY;
  return { ...params, spec: { ...spec, proxy } };
}
