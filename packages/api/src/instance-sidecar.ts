/** Servers that run next to the instance. */
export type InstanceSidecar = {
  /**
   * Run an agent-device daemon next to the device, so an agent can drive it from any machine without
   * installing a simulator or an emulator there. It reports to `status.sidecar.agentDevice`.
   */
  agentDevice?: {
    enabled?: boolean;
    /**
     * Exact agent-device version to run, 0.21.46 or later. A version other than the preinstalled
     * default is installed from npm while the instance starts. Omit it to run the default.
     */
    version?: string;
  };
};

export type InstanceSidecarStatus = {
  agentDevice?: {
    /**
     * Pass this to agent-device as `AGENT_DEVICE_DAEMON_BASE_URL`, and the instance's
     * `status.token` as `AGENT_DEVICE_DAEMON_AUTH_TOKEN`.
     */
    url?: string;
    /** The agent-device version that is running. */
    version?: string;
    /** Why agent-device did not start. The instance still becomes ready without it. */
    errorMessage?: string;
  };
};

/** Endpoints that serve the instance in another tool's own protocol. */
export type InstanceAdapters = {
  t3code?: {
    /**
     * Base URL where T3 Code shows and drives the device. It speaks the protocol of Expo's serve-sim
     * on iOS and serve-emu on Android. Send the control or stream token as a bearer token. GET
     * `<url>/api` describes the stream.
     */
    url: string;
  };
};
