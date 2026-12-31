export interface Targets { hosts: string[]; ports: string[] }
export function targets(authorities: Record<string, unknown>[], storages?: (string | undefined)[]): Targets;
export function nginxMap(list: Targets): string;
