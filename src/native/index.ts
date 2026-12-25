import type { NativePorts } from './types';

export type * from './types';

let ports: NativePorts | null = null;

/** The phone features for this platform. Loaded once, on first use. */
export async function loadPorts(): Promise<NativePorts> {
  ports ??= (await import('./platform')).createPorts();
  return ports;
}

export function setPortsForTests(fake: NativePorts | null): void {
  ports = fake;
}
