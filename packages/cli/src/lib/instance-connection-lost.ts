/**
 * A connection that a command holds open, such as a port forward or a tunnel, is gone for good.
 * withAuth asks the API whether the instance ended, and says so instead.
 */
export class InstanceConnectionLostError extends Error {}
