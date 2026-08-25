/**
 * The ONE evaluation of the org's effective package policy (ADR-215 §Decision).
 *
 * Both require chains ask the same question — the Developer-mode chain (`require-builder.ts`) and
 * the Safe-mode one (`isolated/isolated-require.ts`) — so the answer is computed here once rather
 * than twice. A host that also gates installs (the desktop install pipeline) adapts the same policy
 * through `createAdminPolicyFilter`, so the sentence a member reads is identical wherever they meet
 * the refusal (FR-21).
 *
 * @see ADR-215 (enforcement binding) · ADR-214 (the framework producing the policy)
 * @see ADR-087 D-1 (the `PackageFilter` contract this adapts to)
 */

import { EXTERNAL_BUILTIN_PACKAGES, NODE_BUILTIN_PACKAGES } from '../builtInPackages/registry.js';

import { parseRequireId } from './parse-require-id.js';

import type { PackageFilter } from './package-filter.js';
import type { EffectivePackagePolicy } from './package-gate.js';

/**
 * Require ids the policy never governs — the engine's own bundled library (FR-13).
 *
 * Exempt BY DECISION, and stated explicitly rather than left to fall out of tier order, because the
 * two engines order the gate differently: Developer serves pre-evaluated built-ins at Tier 2
 * *before* the gate, while Safe evaluates the gate *before* dispatching classified built-ins. Left
 * implicit, `deny` would break `_` / `CryptoJS` / `xml2Json` — which resolve through `require()`
 * via the convenience-globals shim — in Safe mode only.
 *
 * Exact ids, not parsed package names: `csv-parse/lib/sync` is the bundled id, so
 * `require('csv-parse')` is a different (and governed) request, and `require('lodash@4.17.21')` or
 * `require('lodash/fp')` fall through to the resolver and are governed too (E-28b).
 */
const ENGINE_BUNDLED_REQUIRE_IDS: ReadonlySet<string> = new Set([
  ...EXTERNAL_BUILTIN_PACKAGES.map((pkg) => pkg.id),
  ...NODE_BUILTIN_PACKAGES.flatMap((pkg) => [pkg.id, `node:${pkg.id}`]),
]);

/** Is this the raw require id of a package the engine bundles? See the set above. */
export function isEngineBundledRequireId(rawId: string): boolean {
  return ENGINE_BUNDLED_REQUIRE_IDS.has(rawId);
}

/**
 * Does the effective policy permit this package at this version?
 *
 * Version granularity (FR-15): an entry with no version permits ANY version; an entry that pins one
 * permits only that exact version — so a differently-versioned request fails (E-03) and an
 * **unversioned** request fails too (E-03b), because it is not the approved version.
 *
 * `version` is the one the caller asked for — it travels on the require id at resolution time and on
 * the spec at install time — so no disk read is needed to answer this, which is what keeps Developer
 * mode's synchronous per-`require()` check permissible (§6.8).
 */
export function isPackageAllowedByPolicy(
  policy: EffectivePackagePolicy,
  packageName: string,
  version: string | undefined,
): boolean {
  if (policy.choice === 'allow_all') return true;
  if (policy.choice === 'deny') return false;

  for (const entry of policy.entries) {
    const approved = parseRequireId(entry);
    if (approved.packageName !== packageName) continue;
    if (approved.version === undefined) return true;
    if (approved.version === version) return true;
  }
  return false;
}

/**
 * The ONE sentence a member reads when the policy refuses their package — in both require chains and
 * at any install gate the host composes this into (FR-21).
 *
 * Three jobs, per the brief: name the cause, attribute it to the organization rather than to the
 * engine, and say who to ask. Deliberately distinguishable from "not found" and from "install
 * failed", which are the two things a reader would otherwise assume.
 *
 * `gr-static-error-messages`: a bounded template over the one user-supplied value — the package name
 * they typed. This is ALSO why the install filter below returns it as its `reason` rather than
 * composing a free-form string: that `reason` is carried verbatim onto the failed install event the
 * UI renders, so a free-form one would be user-facing copy by another route.
 */
export function orgPolicyBlockedMessage(packageId: string): string {
  return `Package '${packageId}' is blocked by your organization's package policy. Ask an admin in your organization to approve it.`;
}

/**
 * Adapt the policy to ADR-087's install-time `PackageFilter`, so it composes with the
 * malicious-package blacklist through `composeFilters` instead of becoming a second,
 * differently-shaped check the installer has to remember to call.
 */
export function createAdminPolicyFilter(policy: EffectivePackagePolicy): PackageFilter {
  return {
    check(packageName, version) {
      if (isPackageAllowedByPolicy(policy, packageName, version)) return { allowed: true };
      return { allowed: false, reason: orgPolicyBlockedMessage(packageName) };
    },
  };
}
