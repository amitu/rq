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
import type { PackageFilter } from './package-filter.js';
import type { EffectivePackagePolicy } from './package-gate.js';
/** Is this the raw require id of a package the engine bundles? See the set above. */
export declare function isEngineBundledRequireId(rawId: string): boolean;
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
export declare function isPackageAllowedByPolicy(policy: EffectivePackagePolicy, packageName: string, version: string | undefined): boolean;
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
export declare function orgPolicyBlockedMessage(packageId: string): string;
/**
 * Adapt the policy to ADR-087's install-time `PackageFilter`, so it composes with the
 * malicious-package blacklist through `composeFilters` instead of becoming a second,
 * differently-shaped check the installer has to remember to call.
 */
export declare function createAdminPolicyFilter(policy: EffectivePackagePolicy): PackageFilter;
