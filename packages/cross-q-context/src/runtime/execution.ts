// cross-q-context — the composed EXECUTION contract (ADR-213 Layer 2). The public `execute(input)`
// surface: it keys off both the primitives (`contract.ts`) and the data model (`model.ts`), so it
// lives one layer above them.

import type {
  ExecutionMetadata,
  FeatureFlags,
  Json,
  RuntimeComponent,
  SandboxHostCallbacks,
  ScriptPhase,
  ScriptExecutionMode,
  StreamReader,
} from './contract.js';
// The event a host is actually handed. Type-only, and mutual with host-types' import of
// `ScriptExecutionInput` from here — erased at build, and it keeps `Sandbox` honest: whoever
// implements this streams inflated results, not the guest's raw ones.
import type { SandboxExecutionEvent } from './engine/host-types.js';
import type { PackageGate } from './definitions/index.js';
import type {
  EntryType,
  EnvironmentVariables,
  GraphQLResponse,
  GrpcScriptResponse,
  HttpResponse,
  ParsedGraphQLRequest,
  ParsedGrpcRequest,
  ParsedHttpRequest,
  ScriptMessageInput,
} from './model.js';

/** Read-side cookie seed for `rq.cookies.jar(host)` (ADR-105): pre-fetched cookies per allowed host. */
export interface CookieJarSeed {
  host: string;
  cookies: readonly Json[];
}

/**
 * The serializable context handed to the guest (JSON-parsed inside the realm). Variable scopes are
 * `key → VariableData` maps; `request`/`response` are the parsed model shapes; `response` is null in
 * the pre-request phase.
 */
export interface ScriptExecutionContext {
  global: EnvironmentVariables;
  collectionVariables: EnvironmentVariables;
  environment: EnvironmentVariables;
  variables: EnvironmentVariables;
  iterationData: EnvironmentVariables;
  secrets: EnvironmentVariables;
  request: ParsedHttpRequest | ParsedGraphQLRequest | ParsedGrpcRequest;
  response: HttpResponse | GraphQLResponse | GrpcScriptResponse | null;
  /** Set only in the on-message phase, re-set per iteration. */
  message?: ScriptMessageInput;
  info: ExecutionMetadata;
  /** Ordered names collection → folders → request, for `rq.execution.location`. */
  location?: readonly string[];
  /** True when the vault-access device setting is off — `rq.vault.*` throws instead of returning empty. */
  secretsAccessDisabled?: boolean;
  /** Hosts granted `rq.cookies.jar(host)` access (ADR-105). Empty = no grants. */
  hostAllowlist: readonly string[];
  cookieJarSeed?: readonly CookieJarSeed[];
  /** Entry-level auth for protocols where auth lives on the entry, not the request (gRPC, MQTT). */
  auth?: Readonly<Record<string, unknown>>;
}

/** One `execute` call's input. */
export interface ScriptExecutionInput {
  script: string;
  phase: ScriptPhase;
  mode: ScriptExecutionMode;
  context: ScriptExecutionContext;
  timeoutMs?: number;
  // App-drop-in fields (optional so the lean executeScript path stays valid; the app supplies them).
  /** Source scriptChain entry id — derives the package-resolution context. */
  entryId?: string;
  /** Entry type for protocol-specific script API dispatch (ADR-136). */
  entryType?: EntryType;
  /** User npm packages available to require() (name → version). */
  userPackages?: Record<string, string>;
  /**
   * The pre-resolved package gate (ADR-215): the malicious-package denied names (ADR-087) and the
   * org's effective package policy (ADR-214). Both are enforced by one synchronous lookup in both
   * require chains. Omit for the ungoverned posture — the default is {@link UNRESTRICTED_PACKAGE_GATE}.
   */
  blacklistedPackages?: PackageGate;
  /** On-message batch (realtime phase): the messages to iterate. */
  messageBatch?: readonly ScriptMessageInput[];
}

/** The engine contract: execute a script, stream events, terminate with a result. */
export interface Sandbox extends RuntimeComponent {
  execute(input: ScriptExecutionInput, hostCallbacks?: SandboxHostCallbacks): Promise<StreamReader<SandboxExecutionEvent>>;
}

/** Feature-flag helper alias (kept for symmetry with the app). */
export type { FeatureFlags };
