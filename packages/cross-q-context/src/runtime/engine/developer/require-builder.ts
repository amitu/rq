import { builtinModules, createRequire } from 'node:module';

import {
  EXTERNAL_BUILTIN_PACKAGES,
  NODE_BUILTIN_PACKAGES,
  UNRESTRICTED_PACKAGE_GATE,
  extractPackageName,
  isEngineBundledRequireId,
  isPackageAllowedByPolicy,
  isUserPackageRequire,
  orgPolicyBlockedMessage,
  parseRequireId,
} from '../../index.js';

import { createPackageError } from './vm-package-evaluator.js';
import { applyDeveloperAsyncTreatment } from './registry-aware-builtins.js';

import type { VmPackageEvaluator } from './vm-package-evaluator.js';

import { VENDOR_IIFES } from '../index.js';

import type { DeveloperAsyncTreatment, PackageGate, PackageResolver } from '../../index.js';
import type { RegistryTimerGlobals } from './registry-aware-builtins.js';
import type { AsyncRegistry } from '../index.js';

// Node's real require — used to resolve Node built-ins that IIFE packages
// depend on at runtime. Use process.cwd() as the base — this module is always
// consumed in Node.js (Electron main, API server) and esbuild bundles it as
// CJS where import.meta.url is empty anyway.
const nodeRequire = createRequire(`file://${process.cwd()}/`);

// Safe Node built-ins available via require() in user scripts.
// Derived from NODE_BUILTIN_PACKAGES (single source of truth in sandbox-definitions).
// Both bare ('crypto') and node:-prefixed ('node:crypto') forms are supported.
// SECURITY: Only modules with no filesystem, network, process, or code execution
// side effects. Dangerous built-ins (child_process, fs, net, vm, etc.) are blocked.
// See ADR-005 for the full security policy and blocked list.
const ALLOWED_NODE_BUILTINS = new Set(NODE_BUILTIN_PACKAGES.flatMap((p) => [p.id, `node:${p.id}`]));

// Bare and `node:`-prefixed id → the module's declared Developer async treatment
// (ADR-219, RQ-5671 Phase 3). Tier 5 returns the REAL Node module, so a module
// that can start async work must be wrapped or its work is invisible to the drain.
const DEVELOPER_ASYNC_BY_ID = new Map<string, DeveloperAsyncTreatment>(
  NODE_BUILTIN_PACKAGES.flatMap((p) => [
    [p.id, p.developerAsync] as const,
    [`node:${p.id}`, p.developerAsync] as const,
  ]),
);

// Blocked Node built-ins — dangerous modules NOT in the safe set.
// Used to give a specific "not allowed" error instead of the generic "not available".
const safeNodeBuiltinIds: ReadonlySet<string> = new Set(NODE_BUILTIN_PACKAGES.map((p) => p.id));
const BLOCKED_NODE_BUILTINS = new Set(
  builtinModules.filter((m) => !m.startsWith('_') && !safeNodeBuiltinIds.has(m)).flatMap((m) => [m, `node:${m}`]),
);

// Pre-compute lookup map: package id → { iife, globalName }
const packageMap = new Map<string, { iife: string; globalName: string }>();
for (const pkg of EXTERNAL_BUILTIN_PACKAGES) {
  const iife: string | undefined = VENDOR_IIFES[pkg.id];
  if (iife) {
    packageMap.set(pkg.id, { iife, globalName: pkg.globalName });
  }
}

/**
 * Pre-evaluates all IIFE packages in the host (Node.js) context.
 * This runs once at module load — packages are evaluated in the full Node.js
 * environment where Buffer, process, ReadableStream, etc. are all available.
 * Results are cached and returned by the require() function injected into the VM.
 */
const hostModules = new Map<string, unknown>();
for (const [id, pkg] of packageMap) {
  const originalRequire = (globalThis as Record<string, unknown>)['require'];
  try {
    // Evaluate in the global scope via indirect eval so `var __pkg = ...`
    // creates a property on globalThis (even in strict mode, indirect eval
    // runs in the global scope where var declarations become global properties).
    // The IIFE needs `require` for Node built-in dependencies.
    (globalThis as Record<string, unknown>)['require'] = nodeRequire;
    // Strip leading "use strict"; — in strict mode, var declarations in eval
    // don't create global properties. The IIFE internals are already strict.
    const iifeCode = pkg.iife.replace(/^"use strict";/, '');
    (0, eval)(iifeCode);
    const mod = (globalThis as Record<string, unknown>)[pkg.globalName];
    if (mod !== undefined) {
      hostModules.set(id, mod);
    }
  } catch (err: unknown) {
    // Package failed to evaluate — will be unavailable via require()
    // eslint-disable-next-line no-console -- Error observability: log failed package evaluation so failures are diagnosable
    console.error(`Failed to pre-evaluate built-in package "${id}"`, err);
  } finally {
    if (originalRequire === undefined) {
      delete (globalThis as Record<string, unknown>)['require'];
    } else {
      (globalThis as Record<string, unknown>)['require'] = originalRequire;
    }
  }
}

function mapResolverError(id: string, err: unknown): Error {
  const message = err instanceof Error ? err.message : String(err);
  const missingMatch = /Cannot find module '(@[^'/]+\/[^'/]+|[^'/]+)'/.exec(message);
  if (missingMatch) {
    const missingDep = missingMatch[1];
    return createPackageError(
      `Package '${id}' failed to load: missing dependency '${missingDep}'. Add '${missingDep}' to your script imports.`,
      { cause: err },
    );
  }
  return createPackageError(`Package '${id}' cannot be used.`, { cause: err });
}

/**
 * Creates a require() function to inject into the VM context.
 *
 * Resolution order (7-tier chain):
 * 1. Per-execution cache → hit? return
 * 2. External built-in packages (IIFE-bundled, pre-evaluated in host context)
 * 3. User-authored packages (.js suffix — delegated to vmEvaluator for VM-realm execution)
 * 3.5. The package gate — ADR-087's denied names, then ADR-215's org package policy (the engine's
 *      own bundled set and the blocked Node built-ins are exempt from the policy term)
 * 4. PackageResolver (user-installed npm packages) → resolve() !== undefined? cache + return
 * 5. Allowed Node built-ins (13 safe modules — see NODE_BUILTIN_PACKAGES)
 * 6. Error with descriptive message
 *
 * ADR-005 §require() Implementation + ADR-087 §Resolution Order
 * ADR-079 §PackageResolver interface, require chain extension
 *
 * @param userPackages — optional map of package name → raw JS source (from custom package library)
 * @param vmEvaluator — optional evaluator that runs source inside the VM context (CommonJS wrapping, cycle detection)
 * @param resolver — optional PackageResolver for user-installed npm packages (ADR-079)
 * @param contextId — optional context identifier routing resolution to the correct per-script node_modules
 * @param blacklistedPackages — the pre-resolved package gate (ADR-215): the blacklist's denied
 *   names plus the org's effective package policy. Both are evaluated by synchronous lookup at
 *   Tier 3.5 — a denied name refuses whatever the policy says, and no `allow_all` overrides it.
 *   Defaults to {@link UNRESTRICTED_PACKAGE_GATE} (the ungoverned posture).
 * @param asyncTreatment — the per-execution `AsyncRegistry` plus the registry-backed timer
 *   globals, used to keep a `require()`d built-in's async work visible to the drain
 *   (ADR-219, RQ-5671 Phase 3). Omit only where no registry exists; the built-ins
 *   are then returned raw, which is the pre-Phase-3 behaviour.
 */
export function createRequireFn(
  userPackages?: Record<string, string>,
  vmEvaluator?: VmPackageEvaluator,
  resolver?: PackageResolver,
  contextId?: string,
  blacklistedPackages: PackageGate = UNRESTRICTED_PACKAGE_GATE,
  asyncTreatment?: { readonly registry: AsyncRegistry<never>; readonly timers: RegistryTimerGlobals },
): (id: string) => unknown {
  const cache = new Map<string, unknown>();

  return function require(id: string): unknown {
    if (typeof id !== 'string') {
      throw new Error('require() argument must be a string');
    }
    if (id === '') {
      throw new Error('Package name cannot be empty.');
    }

    // Tier 1: Return cached module (use has() not !== undefined to handle packages that export falsy values)
    if (cache.has(id)) {
      return cache.get(id);
    }

    // Tier 2: Check if it's a pre-evaluated built-in package
    const mod = hostModules.get(id);
    if (mod !== undefined) {
      cache.set(id, mod);
      return mod;
    }

    // Tier 3: User-authored packages — .js suffix gates this tier (ADR-087).
    //    Both userPackages and vmEvaluator must be present; createRequireFn()
    //    never touches vm.* — it delegates to the evaluator.
    if (isUserPackageRequire(id) && userPackages && vmEvaluator) {
      const name = extractPackageName(id);
      const source = userPackages[name];
      if (source !== undefined) {
        const value = vmEvaluator(name, source);
        cache.set(id, value);
        return value;
      }
      throw createPackageError(
        `Package '${name}' not found in project. Check the package name or create it in the Package Library.`,
      );
    }

    // Tier 3.5: the package gate — the malicious-package denied names (ADR-087) and the org's
    // effective package policy (ADR-215), evaluated by one synchronous in-memory lookup. NO DISK
    // READ is permitted here: this runs per `require()` on the Developer path, and the requested
    // version travels on the require id, so none is needed (FR-15, §6.8).
    //
    // The ungoverned case — no denied names, no org policy — is every host on day one and is
    // short-circuited before the parse, so the gate costs an unrestricted script nothing.
    const ungoverned =
      blacklistedPackages.deniedNames.length === 0 && blacklistedPackages.policy.choice === 'allow_all';
    const parsed = ungoverned ? undefined : parseRequireId(id);
    if (parsed?.packageName) {
      if (blacklistedPackages.deniedNames.includes(parsed.packageName)) {
        throw createPackageError(`Package '${parsed.packageName}' is not allowed.`);
      }
      // The policy governs EXTERNAL packages only. Two exemptions, both explicit rather than
      // implied by tier order — Developer already served the engine's bundled set at Tier 2 above,
      // but Safe evaluates its gate BEFORE dispatching them, so stating the carve-out here is what
      // makes the two engines answer the same script the same way (FR-13). A blocked Node built-in
      // (`fs`, `child_process`) is never an npm package either, and keeps its own Tier 6a message
      // rather than being reattributed to the admin.
      const bareId = id.startsWith('node:') ? id.slice(5) : id;
      const exempt = isEngineBundledRequireId(id) || BLOCKED_NODE_BUILTINS.has(id) || BLOCKED_NODE_BUILTINS.has(bareId);
      if (!exempt && !isPackageAllowedByPolicy(blacklistedPackages.policy, parsed.packageName, parsed.version)) {
        throw createPackageError(orgPolicyBlockedMessage(parsed.packageName));
      }
    }

    // Tier 4: PackageResolver — user-installed npm packages (ADR-079)
    // Returns the module object or undefined (fallthrough sentinel).
    // If the resolver throws, surface the error — it means the package was installed
    // but failed to load (e.g. missing peer dependency).
    if (resolver) {
      try {
        const resolved = resolver.resolve(id, contextId);
        if (resolved !== undefined) {
          cache.set(id, resolved);
          return resolved;
        }
      } catch (err: unknown) {
        throw mapResolverError(id, err);
      }
    }

    // Tier 5: Allow safe Node built-ins (IIFE package dependencies + user-facing modules).
    // SECURITY: Explicit allowlist derived from NODE_BUILTIN_PACKAGES — dangerous
    // modules (child_process, fs, net, vm, etc.) are blocked. See ADR-005.
    if (ALLOWED_NODE_BUILTINS.has(id)) {
      const builtinMod: unknown = nodeRequire(id);
      // Route the module's async work through the AsyncRegistry per its declared
      // treatment (ADR-219). Without this a script can bypass the registry-backed
      // globals entirely — `require('timers').setTimeout(cb, 1000)` was the live
      // instance. When no registry is supplied (older callers) the module is
      // returned untouched, which is the pre-Phase-3 behaviour.
      const treated =
        asyncTreatment === undefined
          ? builtinMod
          : applyDeveloperAsyncTreatment(
              builtinMod,
              DEVELOPER_ASYNC_BY_ID.get(id) ?? 'not-an-async-source',
              asyncTreatment.registry,
              asyncTreatment.timers,
            );
      cache.set(id, treated);
      return treated;
    }

    // Tier 6a: Blocked Node built-in — give a specific security message.
    const bareId = id.startsWith('node:') ? id.slice(5) : id;
    if (BLOCKED_NODE_BUILTINS.has(id) || BLOCKED_NODE_BUILTINS.has(bareId)) {
      throw createPackageError(`Package '${bareId}' cannot be used.`);
    }

    // Tier 6b: Unknown package — throw descriptive error including the package name.
    throw createPackageError(`Package '${id}' not found.`);
  };
}
