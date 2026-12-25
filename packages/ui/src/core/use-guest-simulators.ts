import { useEffect, useState } from 'react';
import { watchGuestSimulators } from './guest-simulators';
import type { GuestSimulator } from './stream-types';

/**
 * The iOS simulators booted inside a macOS instance, kept current while the component is mounted.
 * `simulators` is undefined until the instance reports them, and `error` says why the watch stopped.
 */
export function useGuestSimulators(
  apiUrl: string | undefined,
  token: string | undefined,
): { simulators?: GuestSimulator[]; error?: Error } {
  const [state, setState] = useState<{ simulators?: GuestSimulator[]; error?: Error }>({});
  useEffect(() => {
    setState({});
    if (!apiUrl || !token) return;
    return watchGuestSimulators({
      apiUrl,
      token,
      onChange: (simulators) => setState({ simulators }),
      onError: (error) => setState((previous) => ({ ...previous, error })),
    });
  }, [apiUrl, token]);
  return state;
}
