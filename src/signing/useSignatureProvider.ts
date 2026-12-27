// React hook over the signature registry: current engine, the selector, and a
// convenience `sign` bound to the active provider.

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getActiveProvider,
  getSelectedProviderId,
  listSignatureProviders,
  setSelectedProviderId,
} from './registry';
import { CertInfo, ReadCertificateOptions, SignatureProvider, SignatureProviderId, SignOptions, SignResult } from './types';

export interface UseSignatureProvider {
  providerId: SignatureProviderId;
  provider: SignatureProvider;
  providers: SignatureProvider[];
  /** True once the active engine reports itself usable in this build. */
  available: boolean;
  setProviderId: (id: SignatureProviderId) => void;
  sign: (payload: string, options?: SignOptions) => Promise<SignResult>;
  readCertificate: (options?: ReadCertificateOptions) => Promise<CertInfo>;
}

export function useSignatureProvider(): UseSignatureProvider {
  const [providerId, setId] = useState<SignatureProviderId>(() => getSelectedProviderId());
  const [available, setAvailable] = useState(false);

  const provider = useMemo(() => getActiveProvider(), [providerId]);
  const providers = useMemo(() => listSignatureProviders(), []);

  useEffect(() => {
    let cancelled = false;
    provider
      .isAvailable()
      .then((a) => !cancelled && setAvailable(a))
      .catch(() => !cancelled && setAvailable(false));
    return () => {
      cancelled = true;
    };
  }, [provider]);

  const setProviderId = useCallback((id: SignatureProviderId) => {
    setSelectedProviderId(id);
    setId(id);
  }, []);

  const sign = useCallback(
    async (payload: string, options?: SignOptions) => {
      await provider.init();
      return provider.sign(payload, options);
    },
    [provider],
  );

  const readCertificate = useCallback(
    async (options?: ReadCertificateOptions) => {
      await provider.init();
      return provider.readCertificate(options);
    },
    [provider],
  );

  return { providerId, provider, providers, available, setProviderId, sign, readCertificate };
}
