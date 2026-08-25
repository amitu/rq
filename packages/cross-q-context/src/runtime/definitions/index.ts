export { buildScriptMessage } from './requestResponse.js';
export type { ScriptMessage, MessageAssertions } from './requestResponse.js';
export { PHASE_RESTRICTED } from './types.js';
export { createRqNamespace, type RawMutationEntry, type RawScopeMutations } from './rqMethods.js';
export { ARRAY_METHODS_SHIM } from './arrayMethodsShim.js';
export { CONVENIENCE_GLOBALS_SHIM } from './convenienceGlobalsShim.js';
export {
  CookieJarHostDenied,
  CookieJarInvalidUrl,
  createCookiesNamespace,
  type CookieCallback,
  type CookieJarBridge,
  type ScriptCookie,
  type ScriptCookieInput,
  type ScriptCookieJar,
  type ScriptCookiesNamespace,
} from './cookies.js';
export { type AssertionLibs } from './requestResponse.js';
export {
  createExecutionNamespace,
  SkipRequestSignal,
  type ExecutionDirectiveCollector,
  type RqExecutionNamespace,
  type ScriptExecutionLocation,
} from './execution.js';
export {
  createVisualizer,
  VISUALIZER_DATA_GLOBAL,
  type RqVisualizerNamespace,
  type VisualizerCollector,
  type VisualizerLibs,
} from './visualizer.js';
export {
  createRunRequest,
  RunRequestFailure,
  MAX_RUN_REQUEST_CALLS,
  type RunRequestHeaderList,
  type RunRequestImpl,
  type RunRequestOptions,
  type RunRequestResponse,
  type ScriptRunRequest,
} from './runRequest.js';
// Runtime-contract leaf types the executor's bridges reference (host-injected run-request +
// script-error location + the phase descriptor table). Surfaced from the dependency seam.
export { PHASE_DESCRIPTORS } from './_deps.js';
export type {
  RunRequestDescriptor,
  RunRequestEnvelope,
  RunRequestError,
  RunRequestErrorKind,
  RunRequestHost,
  ScriptErrorLocation,
} from './_deps.js';
export {
  createSendRequest,
  SendRequestError,
  SendRequestInvalidArgs,
  type ScriptHeaderList,
  type ScriptSendRequest,
  type SendRequestBody,
  type SendRequestCallback,
  type SendRequestConfig,
  type SendRequestErrors,
  type SendRequestHeaders,
  type SendRequestInput,
  type SendRequestResponse,
} from './sendRequest.js';
export { GLOBAL_NAMES } from './codegen/globals-list.js';
export {
  DEPRECATED_IDENTIFIERS,
  SHIMMED_IDENTIFIERS,
  createDeprecationProxy,
  createDeprecatedPostmanShims,
  formatDeprecationMessage,
  type DeprecatedIdentifier,
  type DeprecatedIdentifierPolicy,
  type DeprecationEmit,
  type ShimmedIdentifier,
} from './deprecated-identifiers.js';
export {
  EXTERNAL_BUILTIN_PACKAGES,
  NODE_BUILTIN_PACKAGES,
  NODE_TYPES_VERSION,
  type ExternalBuiltinPackage,
  type ExternalBuiltinPackageId,
  type NodeBuiltinPackage,
  type NodeBuiltinPackageId,
  type SafeModeClass,
  type ScriptPackageUnsupportedReason,
  type DeveloperAsyncTreatment,
  type AsyncGlobalName,
} from './builtInPackages/index.js';

export {
  parseRequireId,
  composeFilters,
  type ParsedRequireId,
  type InstallRequest,
  type InstallPackageSpec,
  type InstallEvent,
  type InstallEventResolving,
  type InstallEventDownloading,
  type InstallEventInstalled,
  type InstallEventFailed,
  type InstallEventAlreadyInstalled,
  type InstallErrorCode,
  type InstalledPackage,
  type UninstallRequest,
  type UninstallErrorCode,
  type UninstallResult,
  type PackageFilter,
  type PackageFilterResult,
  type BlacklistEntry,
  type BlacklistEntryPackage,
  type BlacklistEntryVersion,
  type PackageResolver,
  type SafePackageResolver,
  validateRequires,
  type DuplicatePackageError,
  type ExtractedRequire,
  type ValidateRequiresResult,
  type EffectivePackagePolicy,
  type PackageGate,
  UNRESTRICTED_PACKAGE_GATE,
  isEngineBundledRequireId,
  isPackageAllowedByPolicy,
  orgPolicyBlockedMessage,
  createAdminPolicyFilter,
} from './script-packages/index.js';
export {
  USER_PACKAGE_EXTENSION,
  extractPackageName,
  isUserPackageRequire,
  toUserPackageRequireId,
} from './script-packages/user-packages.js';
