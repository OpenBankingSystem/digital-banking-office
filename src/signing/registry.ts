// Signature-provider registry + selection.
//
// The active engine is resolved (highest priority first) from:
//   1. an explicit per-session choice persisted in localStorage (UI dropdown),
//   2. the build default VITE_SIGNATURE_PROVIDER,
//   3. the hard default 'IIT'.

import { CipherProvider } from './providers/cipherProvider';
import { IITProvider } from './providers/iitProvider';
import { SignatureProvider, SignatureProviderId } from './types';

const env = (import.meta as any).env ?? {};

const PROVIDERS: Record<SignatureProviderId, SignatureProvider> = {
  IIT: new IITProvider(),
  CIPHER: new CipherProvider(),
};

const STORAGE_KEY = 'mintbank.signatureProvider';

function isValidId(v: unknown): v is SignatureProviderId {
  return v === 'IIT' || v === 'CIPHER';
}

function envDefault(): SignatureProviderId {
  const v = String(env.VITE_SIGNATURE_PROVIDER ?? '').toUpperCase();
  return isValidId(v) ? v : 'IIT';
}

/** All registered engines, in display order. */
export function listSignatureProviders(): SignatureProvider[] {
  return [PROVIDERS.IIT, PROVIDERS.CIPHER];
}

/** Currently selected engine id. */
export function getSelectedProviderId(): SignatureProviderId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isValidId(saved)) return saved;
  } catch {
    /* ignore */
  }
  return envDefault();
}

/** Persist the user's engine choice. */
export function setSelectedProviderId(id: SignatureProviderId): void {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    /* ignore */
  }
}

export function getProvider(id: SignatureProviderId): SignatureProvider {
  return PROVIDERS[id];
}

/** The active engine per the current selection. */
export function getActiveProvider(): SignatureProvider {
  return getProvider(getSelectedProviderId());
}
