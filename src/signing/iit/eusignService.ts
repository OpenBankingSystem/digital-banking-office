import * as sdkModule from 'euscp';
import type {
  EndUser as EndUserInstance,
  EndUserCertificate,
  EndUserEvents,
  EndUserLibraryInfoSW,
  EndUserOwnerInfo,
  EndUserSettings,
  KSPSettings,
} from 'euscp';
import type { CertInfo, CloudKsp, SignResult as ProviderSignResult } from '../types';

// The vendor package is CommonJS. This also supports native ESM test imports.
const sdk = (sdkModule as typeof sdkModule & { default?: typeof sdkModule }).default ?? sdkModule;
const { EndUser, EndUserConstants, EndUserKeyMedia } = sdk;
const { EndUserLibraryType, EndUserEventType } = EndUserConstants;
/** False in a build without the vendor's library: see vendor/iit/README.md. */
export const libraryInstalled = !('missing' in sdk);
const env: Record<string, string | undefined> = import.meta.env ?? {};
const baseUrl = env.BASE_URL ?? '/';
const rawProxyUrl = (env.VITE_SIGN_PROXY_URL ?? '/sign-proxy/proxy').trim();
const proxyUrl = rawProxyUrl.toLowerCase() === 'direct' ? '' : rawProxyUrl;

export type { CertInfo, CloudKsp } from '../types';
export type SignResult = Pick<ProviderSignResult, 'signature' | 'certInfo'>;
export type CloudConfirmEvent = EndUserEvents.EndUserConfirmKSPOperationEvent;
export type KeyMediaType = { index: number; name: string };
export type KeyMediaDevice = { typeIndex: number; deviceIndex: number; name: string };
export interface VerifyResult { valid: boolean; message: string }

// IIT and Diia endpoints require the deployment's provider configuration.
// SmartID uses the provider's production IIT interface and confirmation flow.
const cloudProviders: KSPSettings[] = [{
  name: 'PB',
  ksp: EndUserConstants.EU_KSP_PB,
  address: 'https://acsk.privatbank.ua/cloud/api/back/',
  port: '',
  directAccess: true,
  clientIdPrefix: 'IIT_',
  confirmationURL: 'https://www.privat24.ua/rd/kep',
  mobileAppName: 'Приват24',
  codeEDRPOU: '14360570',
  ...(env.VITE_PB_SYSTEM_ID?.trim() ? { systemId: env.VITE_PB_SYSTEM_ID.trim() } : {}),
}];
for (const [name, address, ksp] of [
  ['IIT', env.VITE_IIT_KSP_URL, EndUserConstants.EU_KSP_IIT],
  ['DIIA', env.VITE_DIIA_KSP_URL, EndUserConstants.EU_KSP_DIIA],
] as const) {
  if (address?.trim()) cloudProviders.push({ name, address: address.trim(), port: '', ksp, directAccess: false });
}

const settings: EndUserSettings = {
  language: 'uk',
  encoding: 'UTF-8',
  httpProxyServiceURL: proxyUrl,
  directAccess: proxyUrl === '',
  CAs: `${baseUrl}data/CAs.json`,
  CACertificates: `${baseUrl}data/CACertificates.p7b`,
  KSPs: cloudProviders,
};

const cloudHandlers = new Set<(event: CloudConfirmEvent) => void>();
export function onCloudConfirm(handler: (event: CloudConfirmEvent) => void): () => void {
  cloudHandlers.add(handler);
  return () => { cloudHandlers.delete(handler); };
}

let jsInstance: EndUserInstance | null = null;
let jsInitialization: Promise<EndUserInstance> | null = null;
let swInstance: EndUserInstance | null = null;
let swInitialization: Promise<EndUserInstance> | null = null;

/** File/cloud keys use the browser worker; only tokens initialize SignWeb. */
export function loadEuSign(libraryType: number = EndUserLibraryType.JS): Promise<EndUserInstance> {
  const software = libraryType === EndUserLibraryType.SW;
  const existing = software ? swInstance : jsInstance;
  const initializing = software ? swInitialization : jsInitialization;
  if (existing) return Promise.resolve(existing);
  if (initializing) return initializing;
  const initializingLibrary = (async () => {
    const eu = new EndUser(undefined, software ? EndUserLibraryType.SW : EndUserLibraryType.JS);
    try {
      await eu.Initialize(settings);
      await eu.AddEventListener(EndUserEventType.ConfirmKSPOperation, event => {
        for (const handler of cloudHandlers) {
          try { handler(event as CloudConfirmEvent); }
          catch { /* One UI subscriber must not interrupt another. */ }
        }
      });
      if (software) swInstance = eu;
      else jsInstance = eu;
      return eu;
    } catch (error) {
      if (software) swInitialization = null;
      else jsInitialization = null;
      await eu.Destroy().catch(() => undefined);
      throw error;
    }
  })();
  if (software) swInitialization = initializingLibrary;
  else jsInitialization = initializingLibrary;
  return initializingLibrary;
}

/** A rejected key operation must release the next operation in the queue. */
export function createOperationQueue() {
  let tail: Promise<void> = Promise.resolve();
  return function run<T>(operation: () => Promise<T>): Promise<T> {
    const result = tail.then(operation);
    tail = result.then(() => undefined, () => undefined);
    return result;
  };
}
const runJsOperation = createOperationQueue();
const runSwOperation = createOperationQueue();

/** Decode the backend content once; never sign its base64 representation. */
export function payloadBytes(payload: string, encoding: 'UTF-8' | 'BASE64' = 'UTF-8'): Uint8Array {
  if (encoding === 'UTF-8') return new TextEncoder().encode(payload);
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(payload)) {
    throw new Error('Некоректне base64-кодування даних для підпису');
  }
  const binary = atob(payload);
  if (btoa(binary) !== payload) throw new Error('Неканонічне base64-кодування даних для підпису');
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}
function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}
async function digestHex(algorithm: string, bytes: Uint8Array): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Для підписання потрібне захищене HTTPS-з’єднання');
  const digest = await globalThis.crypto.subtle.digest(algorithm, new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
function dateIso(value: Date | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
function dnFields(dn: string): Record<string, string> {
  return Object.fromEntries(dn.split(/[;,]/).flatMap(part => {
    const index = part.indexOf('=');
    return index < 0 ? [] : [[part.slice(0, index).trim(), part.slice(index + 1).trim()]];
  }));
}

async function certificateInfo(owner: EndUserOwnerInfo, certificate: EndUserCertificate): Promise<CertInfo> {
  if (!certificate.data?.length) throw new Error('Бібліотека не повернула сертифікат підписувача');
  const info = certificate.infoEx;
  const subject = info ?? owner;
  const subjectDn = subject.subject ?? '';
  const issuer = subject.issuer ?? '';
  const issuerFields = dnFields(issuer);
  const [sha1, sha256] = await Promise.all([
    digestHex('SHA-1', certificate.data), digestHex('SHA-256', certificate.data),
  ]);
  return {
    subjectCN: subject.subjCN ?? '', subjectFullName: subject.subjFullName ?? '',
    subjectOrg: subject.subjOrg ?? '', subjectOrgUnit: subject.subjOrgUnit ?? '',
    subjectCountry: info?.subjCountry || dnFields(subjectDn).C || '',
    subjectState: subject.subjState ?? '', subjectLocality: subject.subjLocality ?? '',
    subjectAddress: subject.subjAddress ?? '', subjectTitle: subject.subjTitle ?? '',
    subjectPhone: subject.subjPhone ?? '', subjectEDRPOU: subject.subjEDRPOUCode ?? '',
    subjectDRFO: subject.subjDRFOCode ?? '', subjectEMail: subject.subjEMail ?? '',
    subjectDN: subjectDn, issuer, issuerCN: subject.issuerCN ?? '',
    issuerOrg: issuerFields.O ?? '', issuerCountry: issuerFields.C ?? '',
    issuerLocality: issuerFields.L ?? '', issuerSerialNumber: issuerFields.SERIALNUMBER ?? issuerFields.Serial ?? '',
    serial: subject.serial ?? '', certBegin: dateIso(info?.certBeginTime), certEnd: dateIso(info?.certEndTime),
    fingerprint: info?.fingerprint || sha1, fingerprintSha1: sha1, fingerprintSha256: sha256,
    certificateBase64: base64(certificate.data),
    publicKeyType: info?.publicKeyType == null ? '' : String(info.publicKeyType),
    publicKeyBits: info?.publicKeyBits ?? null, keyUsage: info?.keyUsage ?? '', extKeyUsages: info?.extKeyUsages ?? '',
    crlUrl: info?.crlDistribPoint1 || info?.crlDistribPoint2 || '',
    ocspUrl: info?.OCSPAccessInfo ?? '', tspUrl: info?.TSPAccessInfo ?? '',
    isQSCD: info?.isQSCD, certificatePolicies: info?.policies ?? '',
  };
}

function signingCertificate(owner: EndUserOwnerInfo, certificates: EndUserCertificate[]): EndUserCertificate {
  const signing = certificates.filter(certificate =>
    certificate.data?.length && certificate.infoEx &&
    (certificate.infoEx.keyUsageType & (EndUserConstants.EU_KEY_USAGE_DIGITAL_SIGNATURE | EndUserConstants.EU_KEY_USAGE_NON_REPUDATION)) !== 0,
  );
  const exact = signing.find(certificate => certificate.infoEx.serial === owner.serial && certificate.infoEx.issuer === owner.issuer);
  const certificate = exact ?? signing[0];
  if (!certificate) throw new Error('Не знайдено сертифікат, придатний для підписання');
  return certificate;
}

export function signatureAlgorithm(publicKeyType: number): number {
  switch (publicKeyType) {
    case EndUserConstants.EU_CERT_KEY_TYPE_DSTU4145: return EndUserConstants.EU_CTX_SIGN_DSTU4145_WITH_GOST34311;
    case EndUserConstants.EU_CERT_KEY_TYPE_RSA: return EndUserConstants.EU_CTX_SIGN_RSA_WITH_SHA;
    case EndUserConstants.EU_CERT_KEY_TYPE_ECDSA: return EndUserConstants.EU_CTX_SIGN_ECDSA_WITH_SHA;
    default: throw new Error('Непідтримуваний алгоритм особистого ключа');
  }
}

async function withPrivateKey<T>(
  libraryType: number,
  read: (eu: EndUserInstance) => Promise<EndUserOwnerInfo>,
  operation: (eu: EndUserInstance, owner: EndUserOwnerInfo, certificate: EndUserCertificate) => Promise<T>,
): Promise<T> {
  const run = libraryType === EndUserLibraryType.SW ? runSwOperation : runJsOperation;
  return run(async () => {
    const eu = await loadEuSign(libraryType);
    try {
      const owner = await read(eu);
      const certificate = signingCertificate(owner, await eu.GetOwnCertificates());
      return await operation(eu, owner, certificate);
    } finally {
      try { await eu.ResetPrivateKey(); }
      catch (error) {
        // Discard a library whose key could not be cleared before accepting another operation.
        if (libraryType === EndUserLibraryType.SW) { swInstance = null; swInitialization = null; }
        else { jsInstance = null; jsInitialization = null; }
        await eu.Destroy().catch(() => undefined);
        throw error;
      }
    }
  });
}

async function signLoadedKey(
  eu: EndUserInstance, owner: EndUserOwnerInfo, certificate: EndUserCertificate, data: Uint8Array,
): Promise<SignResult> {
  // external=true, appendCert=true, asBase64String=true; preserve the exact bytes.
  const signature = await eu.SignDataEx(signatureAlgorithm(certificate.infoEx.publicKeyType), data, true, true, true);
  if (typeof signature !== 'string' || !signature) throw new Error('Бібліотека не повернула відокремлений підпис');
  // Read the actual certificate embedded in the resulting CMS, rather than assuming certificate order.
  const signer = await eu.GetSigner(signature, 0);
  if (Array.isArray(signer)) throw new Error('Неочікуваний формат сертифіката підписувача');
  return { signature, certInfo: await certificateInfo(owner, signer) };
}
function ensureData(data: string | Uint8Array): Uint8Array {
  const bytes = typeof data === 'string' ? payloadBytes(data) : new Uint8Array(data);
  if (!bytes.length) throw new Error('Дані для підпису порожні');
  return bytes;
}
function keyMedia(typeIndex: number, deviceIndex: number, password: string) {
  if (!Number.isInteger(typeIndex) || !Number.isInteger(deviceIndex) || typeIndex < 0 || deviceIndex < 0) {
    throw new Error('Не обрано носій з особистим ключем');
  }
  if (!password) throw new Error('Пароль не вказано');
  const media = new EndUserKeyMedia();
  media.typeIndex = typeIndex; media.devIndex = deviceIndex; media.password = password;
  return media;
}
function cloudProvider(name: CloudKsp): KSPSettings {
  const provider = cloudProviders.find(candidate => candidate.name === name);
  if (!provider) throw new Error('Хмарного провайдера не налаштовано');
  return provider;
}
export function isQrKsp(name: CloudKsp): boolean { return !!cloudProvider(name).confirmationURL; }
function cloudRead(name: CloudKsp, identifier: string) {
  const provider = cloudProvider(name);
  if (!provider.confirmationURL && !identifier.trim()) throw new Error('Ідентифікатор не вказано');
  return (eu: EndUserInstance) => eu.ReadPrivateKeyKSP(provider.confirmationURL ? '' : identifier.trim(), name, true);
}
async function fileRead(file: File, password: string) {
  if (!file) throw new Error('Файл ключа не вказано');
  if (!password) throw new Error('Пароль не вказано');
  const key = new Uint8Array(await file.arrayBuffer());
  return async (eu: EndUserInstance) => {
    try { return await eu.ReadPrivateKeyBinary(key, password); }
    finally { key.fill(0); }
  };
}

export async function signText(keyFile: File, password: string, payload: string | Uint8Array): Promise<SignResult> {
  const bytes = ensureData(payload);
  return withPrivateKey(EndUserLibraryType.JS, await fileRead(keyFile, password),
    (eu, owner, certificate) => signLoadedKey(eu, owner, certificate, bytes));
}
export async function signTextWithToken(typeIndex: number, deviceIndex: number, password: string, payload: string | Uint8Array): Promise<SignResult> {
  const bytes = ensureData(payload);
  const media = keyMedia(typeIndex, deviceIndex, password);
  return withPrivateKey(EndUserLibraryType.SW, eu => eu.ReadPrivateKey(media),
    (eu, owner, certificate) => signLoadedKey(eu, owner, certificate, bytes));
}
export async function signTextWithCloud(name: CloudKsp, identifier: string, payload: string | Uint8Array): Promise<SignResult> {
  const bytes = ensureData(payload);
  return withPrivateKey(EndUserLibraryType.JS, cloudRead(name, identifier),
    (eu, owner, certificate) => signLoadedKey(eu, owner, certificate, bytes));
}
export async function signFile(keyFile: File, password: string, file: File): Promise<SignResult> {
  if (!file) throw new Error('Файл для підпису не обрано');
  return signText(keyFile, password, new Uint8Array(await file.arrayBuffer()));
}
export async function signFileWithToken(typeIndex: number, deviceIndex: number, password: string, file: File): Promise<SignResult> {
  if (!file) throw new Error('Файл для підпису не обрано');
  return signTextWithToken(typeIndex, deviceIndex, password, new Uint8Array(await file.arrayBuffer()));
}
export async function signFileWithCloud(name: CloudKsp, identifier: string, file: File): Promise<SignResult> {
  if (!file) throw new Error('Файл для підпису не обрано');
  return signTextWithCloud(name, identifier, new Uint8Array(await file.arrayBuffer()));
}
export async function readCertificateInfo(keyFile: File, password: string): Promise<CertInfo> {
  return withPrivateKey(EndUserLibraryType.JS, await fileRead(keyFile, password),
    (_eu, owner, certificate) => certificateInfo(owner, certificate));
}
export async function readCertificateInfoFromToken(typeIndex: number, deviceIndex: number, password: string): Promise<CertInfo> {
  const media = keyMedia(typeIndex, deviceIndex, password);
  return withPrivateKey(EndUserLibraryType.SW, eu => eu.ReadPrivateKey(media),
    (_eu, owner, certificate) => certificateInfo(owner, certificate));
}
export async function readCertificateInfoFromCloud(name: CloudKsp, identifier: string): Promise<CertInfo> {
  return withPrivateKey(EndUserLibraryType.JS, cloudRead(name, identifier),
    (_eu, owner, certificate) => certificateInfo(owner, certificate));
}

/** No attached-signature fallback: failed detached verification always fails. */
export async function verifyDetachedSignature(
  verifier: Pick<EndUserInstance, 'VerifyData'>, bytes: Uint8Array, signatureBase64: string,
): Promise<VerifyResult> {
  if (!bytes.length) throw new Error('Оригінальні дані порожні');
  if (!signatureBase64) throw new Error('Підпис порожній');
  const result = await verifier.VerifyData(new Uint8Array(bytes), signatureBase64, -1);
  const signers = Array.isArray(result) ? result : [result];
  if (!signers.length || signers.some(signer => !signer?.ownerInfo)) throw new Error('Не отримано результат перевірки підписувачів');
  return { valid: true, message: 'Відокремлений підпис валідний і відповідає цим даним' };
}
export async function verifySignedBytes(bytes: Uint8Array, signatureBase64: string): Promise<VerifyResult> {
  return runJsOperation(async () => verifyDetachedSignature(await loadEuSign(EndUserLibraryType.JS), bytes, signatureBase64));
}
export async function verifySignedText(originalText: string, signatureBase64: string): Promise<VerifyResult> {
  return verifySignedBytes(payloadBytes(originalText), signatureBase64);
}
export async function verifySignedFile(file: File, signatureBase64: string): Promise<VerifyResult> {
  if (!file) throw new Error('Файл не обрано');
  return verifySignedBytes(new Uint8Array(await file.arrayBuffer()), signatureBase64);
}

async function keyMedias(): Promise<InstanceType<typeof EndUserKeyMedia>[]> {
  return runSwOperation(async () => (await loadEuSign(EndUserLibraryType.SW)).GetKeyMedias());
}
export async function getKMTypes(): Promise<KeyMediaType[]> {
  const types = new Map<number, KeyMediaType>();
  for (const media of await keyMedias()) types.set(media.typeIndex, { index: media.typeIndex, name: media.type ?? '' });
  return [...types.values()].sort((a, b) => a.index - b.index);
}
export async function getKMDevices(typeIndex: number): Promise<KeyMediaDevice[]>;
export async function getKMDevices(typeIndices: number[]): Promise<Array<{ kmType: KeyMediaType; devices: KeyMediaDevice[] }>>;
export async function getKMDevices(arg: number | number[]): Promise<KeyMediaDevice[] | Array<{ kmType: KeyMediaType; devices: KeyMediaDevice[] }>> {
  const medias = await keyMedias();
  const devices = (typeIndex: number) => medias.filter(media => media.typeIndex === typeIndex)
    .map(media => ({ typeIndex, deviceIndex: media.devIndex, name: media.device || media.visibleName || '' }));
  if (typeof arg === 'number') return devices(arg);
  return arg.map(typeIndex => ({ kmType: { index: typeIndex, name: medias.find(media => media.typeIndex === typeIndex)?.type ?? '' }, devices: devices(typeIndex) }));
}
async function softwareLibraryInfo(): Promise<EndUserLibraryInfoSW | null> {
  const probe = new EndUser(undefined, EndUserLibraryType.SW);
  try { return await probe.GetLibraryInfo() as EndUserLibraryInfoSW; }
  catch { return null; }
  finally { await probe.Destroy().catch(() => undefined); }
}
export async function isWebExtensionSupported(): Promise<boolean> {
  return (await softwareLibraryInfo())?.isWebExtensionSupported === true;
}
export async function isWebExtensionInstalled(): Promise<boolean> {
  return (await softwareLibraryInfo())?.isWebExtensionInstalled === true;
}
