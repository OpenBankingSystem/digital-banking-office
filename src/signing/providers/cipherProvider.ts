// Cipher signing engine (Cryptolib / «Сайфер»).
//
// SCAFFOLD: implement against the Cipher SDK. If Cipher is a browser JS library,
// call it directly here (like ІІТ). If it's a server-side service, this provider
// should POST the payload to a backend endpoint that talks to Cipher and returns
// the CAdES signature + certificate fields — the SignResult/CertInfo shape stays
// identical, so nothing downstream changes.

import {
  CertInfo,
  ReadCertificateOptions,
  SignatureProvider,
  SignatureUnavailableError,
  SignOptions,
  SignResult,
} from '../types';

const NOT_WIRED =
  'Cipher engine is not wired in this build yet. Provide the Cipher SDK / service endpoint to enable it.';

export class CipherProvider implements SignatureProvider {
  readonly id = 'CIPHER' as const;
  readonly displayName = 'Cipher (Cryptolib)';

  async isAvailable(): Promise<boolean> {
    return false;
  }

  async init(): Promise<void> {
    // no-op until the Cipher SDK / endpoint is provided
  }

  async sign(_payload: string, _options?: SignOptions): Promise<SignResult> {
    throw new SignatureUnavailableError('CIPHER', NOT_WIRED);
  }

  async readCertificate(_options?: ReadCertificateOptions): Promise<CertInfo> {
    throw new SignatureUnavailableError('CIPHER', NOT_WIRED);
  }
}
