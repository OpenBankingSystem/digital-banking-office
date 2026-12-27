// ІІТ browser signing with file keys, SignWeb tokens and configured cloud providers.

import {
  CertInfo,
  ReadCertificateOptions,
  SignatureProvider,
  SignOptions,
  SignResult,
} from '../types';
import {
  loadEuSign,
  readCertificateInfo,
  readCertificateInfoFromToken,
  readCertificateInfoFromCloud,
  payloadBytes,
  signText,
  signTextWithCloud,
  signTextWithToken,
} from '../iit/eusignService';

export class IITProvider implements SignatureProvider {
  readonly id = 'IIT' as const;
  readonly displayName = 'ІІТ (EUSign)';

  private initialized = false;

  async isAvailable(): Promise<boolean> {
    // The euscp library is bundled; treat the engine as available in the browser.
    return typeof window !== 'undefined';
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    await loadEuSign();
    this.initialized = true;
  }

  async sign(payload: string, options: SignOptions = {}): Promise<SignResult> {
    const method = options.method ?? 'FILE';
    const bytes = payloadBytes(payload, options.payloadEncoding);

    if (method === 'TOKEN') {
      const { tokenTypeIndex, tokenDeviceIndex, password } = options;
      if (tokenTypeIndex == null || tokenDeviceIndex == null) {
        throw new Error('Не обрано носій з особистим ключем');
      }
      const r = await signTextWithToken(tokenTypeIndex, tokenDeviceIndex, password ?? '', bytes);
      return { ...r, engine: 'IIT', method: 'TOKEN' };
    }

    if (method === 'CLOUD') {
      const { cloudKsp, cloudIdentifier } = options;
      if (!cloudKsp) throw new Error('Не вказано хмарний провайдер');
      const r = await signTextWithCloud(cloudKsp, cloudIdentifier ?? '', bytes);
      return { ...r, engine: 'IIT', method: 'CLOUD', cloudKsp };
    }

    // FILE (default)
    const { keyFile, password } = options;
    if (!keyFile) throw new Error('Не обрано файл ключа');
    const r = await signText(keyFile, password ?? '', bytes);
    return { ...r, engine: 'IIT', method: 'FILE' };
  }

  async readCertificate(options: ReadCertificateOptions = {}): Promise<CertInfo> {
    const method = options.method ?? 'FILE';

    if (method === 'TOKEN') {
      const { tokenTypeIndex, tokenDeviceIndex, password } = options;
      if (tokenTypeIndex == null || tokenDeviceIndex == null) {
        throw new Error('Не обрано носій з особистим ключем');
      }
      return readCertificateInfoFromToken(tokenTypeIndex, tokenDeviceIndex, password ?? '');
    }

    if (method === 'CLOUD') {
      if (!options.cloudKsp) throw new Error('Не вказано хмарний провайдер');
      return readCertificateInfoFromCloud(options.cloudKsp, options.cloudIdentifier ?? '');
    }

    const { keyFile, password } = options;
    if (!keyFile) throw new Error('Не обрано файл ключа');
    return readCertificateInfo(keyFile, password ?? '');
  }
}
