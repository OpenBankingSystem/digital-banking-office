// Stands in for the `euscp` package when the bank has not added it. See vendor/iit/README.md.
// The build and the type check choose this file only when node_modules/euscp is absent.

export const missing = true;
export const MISSING_LIBRARY = 'Бібліотеку підпису ІІТ не встановлено. Зверніться до банку.';

export class EndUser {
  [member: string]: any;
  constructor(..._options: unknown[]) { throw Object.assign(new Error(MISSING_LIBRARY), { name: 'SigningLibraryMissing' }); }
  VerifyData(..._data: unknown[]): Promise<any> { throw new Error(MISSING_LIBRARY); }
}
export class EndUserKeyMedia { [member: string]: any; }
export const EndUserConstants: any = { EndUserLibraryType: { JS: 1, SW: 2 }, EndUserEventType: {} };

export type EndUserCertificate = any;
export type EndUserLibraryInfoSW = any;
export type EndUserOwnerInfo = any;
export type EndUserSettings = any;
export type KSPSettings = any;
export declare namespace EndUserEvents { type EndUserConfirmKSPOperationEvent = any; }
