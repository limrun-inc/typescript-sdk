import { LimrunError } from '../core/error';

/** What a create names in `spec.proxy` to ask for the residential proxy Limrun runs. */
const RESIDENTIAL_PROXY = 'limrun/residential';

/**
 * Turns `spec.residentialProxy` into the proxy value the API takes. An API that predates the
 * residential proxy would ignore an unknown field and start an instance that leaves directly; it
 * refuses this value, which is no valid proxy name.
 */
export function withResidentialProxy<
  P extends { spec?: { residentialProxy?: boolean; proxy?: string; tunnel?: string } },
>(params: P): P {
  if (!params.spec || !('residentialProxy' in params.spec)) return params;
  const { residentialProxy, ...spec } = params.spec;
  if (!residentialProxy) return { ...params, spec };
  if (spec.proxy !== undefined || spec.tunnel !== undefined) {
    throw new LimrunError('spec.residentialProxy cannot be combined with spec.proxy or spec.tunnel.');
  }
  return { ...params, spec: { ...spec, proxy: RESIDENTIAL_PROXY } };
}
