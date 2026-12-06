// Shared types and the network protocol, used by sim, server and client.
// Filled in from M1 onward. Kept deliberately small for now.

/** Bumped whenever the client/server message format changes. */
export const PROTOCOL_VERSION = 1;

export type ResourceKind = 'food' | 'wood' | 'stone';

export const RESOURCE_KINDS: readonly ResourceKind[] = ['food', 'wood', 'stone'];
