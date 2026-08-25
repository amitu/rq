// The package gate (ADR-215) — first-class in cross-q-context. Two terms, the malicious-package
// denied names (ADR-087) and the org's effective package policy (ADR-214), enforced by one
// synchronous lookup in BOTH require chains, with the engine's own bundled library exempt. Run:
// node this-file.
import assert from 'node:assert/strict';

import {
  isPackageAllowedByPolicy,
  isEngineBundledRequireId,
  createAdminPolicyFilter,
  UNRESTRICTED_PACKAGE_GATE,
} from '../dist/runtime/definitions/index.js';
import { NodeSandbox, DispatchingSandbox } from '../dist/runtime/engine/index.js';

let passed = 0;
const ok = (name) => {
  passed++;
  console.log(`  ✓ ${name}`);
};

const sel = (...entries) => ({ choice: 'allow_selected', entries });

// ── unit: isPackageAllowedByPolicy — the version granularity is the substance (FR-15) ──
assert.equal(isPackageAllowedByPolicy({ choice: 'allow_all' }, 'lodash', undefined), true);
assert.equal(isPackageAllowedByPolicy({ choice: 'deny' }, 'lodash', '4.17.21'), false);
assert.equal(isPackageAllowedByPolicy(sel('lodash'), 'axios', undefined), false, 'a name not on the list is refused');
assert.equal(isPackageAllowedByPolicy(sel('lodash'), 'lodash', '9.9.9'), true, 'unversioned entry → any version');
assert.equal(isPackageAllowedByPolicy(sel('lodash@4.17.21'), 'lodash', '4.17.20'), false, 'pinned refuses other (E-03)');
assert.equal(isPackageAllowedByPolicy(sel('lodash@4.17.21'), 'lodash', undefined), false, 'pinned refuses unversioned (E-03b)');
assert.equal(isPackageAllowedByPolicy(sel('@faker-js/faker@9.0.0'), '@faker-js/faker', '9.0.0'), true, 'scoped @ is not a version');
ok('isPackageAllowedByPolicy honours FR-15 version granularity (incl E-03b + scoped names)');

// ── unit: isEngineBundledRequireId — exact ids only, so a near-miss stays governed (E-28b) ──
assert.equal(isEngineBundledRequireId('lodash'), true);
assert.equal(isEngineBundledRequireId('node:crypto'), true);
assert.equal(isEngineBundledRequireId('csv-parse/lib/sync'), true);
assert.equal(isEngineBundledRequireId('csv-parse'), false);
assert.equal(isEngineBundledRequireId('left-pad'), false);
ok('isEngineBundledRequireId matches exact bundled ids only (E-28b)');

// ── unit: createAdminPolicyFilter — the bounded, attributed FR-21 reason ──
const denied = createAdminPolicyFilter({ choice: 'deny' }).check('left-pad', undefined);
assert.equal(denied.allowed, false);
assert.ok(
  denied.reason.includes("blocked by your organization's package policy") && denied.reason.includes('Ask an admin'),
  'the install reason is the same attributed sentence the require chains throw',
);
assert.deepEqual(createAdminPolicyFilter(sel('lodash')).check('lodash', '4.17.21'), { allowed: true });
ok('createAdminPolicyFilter returns the bounded, attributed FR-21 reason');

// ── engine: the gate enforced END-TO-END in BOTH engines ──
const context = {
  global: {}, collectionVariables: {}, environment: {}, variables: {}, iterationData: {}, secrets: {},
  request: { url: 'https://example.com', method: 'GET', headers: [], queryParams: [], pathVariables: [], body: { contentType: 'none', formUrlEncoded: [], formData: [] }, contentType: 'none' },
  response: null,
  info: { requestId: 'r1', requestName: 'demo', iteration: 0, iterationCount: 1, entryIndex: 0, totalEntries: 1, collectionId: null },
  hostAllowlist: [],
};

async function drain(reader) {
  const events = [];
  let r;
  while (!(r = await reader.read()).done) events.push(r.value);
  return events;
}

// Catches the require in-script and writes the outcome to the environment so the SAME assertion
// reads both engines: 'resolved' when require() succeeded, 'ERR:<message>' when the gate threw.
async function requireOutcome(pkg, gate, mode) {
  const script = `try { require(${JSON.stringify(pkg)}); bru.setEnvVar('r', 'resolved'); } catch (e) { bru.setEnvVar('r', 'ERR:' + e.message); }`;
  const dispatcher = new DispatchingSandbox(new NodeSandbox());
  const res = (await drain(await dispatcher.execute({
    script, phase: 'post-response', mode, context, entryId: 'pol-1', entryType: 'http', blacklistedPackages: gate,
  }))).find((e) => e.type === 'result')?.result;
  assert.ok(res && !res.error, `the script itself must not hard-error in ${mode} (got: ${res?.error})`);
  return res.mutationDiff.environment.r.localValue;
}

const DENY = { deniedNames: [], policy: { choice: 'deny' } };
const ALLOW_LEFT_PAD = { deniedNames: [], policy: sel('left-pad') };

for (const mode of ['developer', 'safe']) {
  // A deny policy refuses an ordinary package with the attributed sentence.
  const refused = await requireOutcome('left-pad', DENY, mode);
  assert.ok(refused.startsWith('ERR:'), `${mode}: deny throws for left-pad`);
  assert.ok(refused.includes("blocked by your organization's package policy"), `${mode}: attributed org-policy message`);

  // The engine's own bundled library is EXEMPT — lodash resolves even under deny (FR-13).
  const bundled = await requireOutcome('lodash', DENY, mode);
  assert.equal(bundled, 'resolved', `${mode}: bundled lodash is exempt from the policy under deny`);

  // allow_selected permits the name PAST the gate — it then fails later as not-installed, which is
  // NOT an org-policy refusal (proving the gate let it through rather than blocking it).
  const permitted = await requireOutcome('left-pad', ALLOW_LEFT_PAD, mode);
  assert.ok(!permitted.includes('organization'), `${mode}: allow_selected lets left-pad past the gate`);
}
ok('the gate enforces deny / bundled-exemption / allow_selected identically in both engines');

// The ungoverned default costs an unrestricted script nothing — an unknown package still resolves
// or 404s on its own merits, never on the (absent) policy.
const ungoverned = await requireOutcome('lodash', UNRESTRICTED_PACKAGE_GATE, 'developer');
assert.equal(ungoverned, 'resolved', 'UNRESTRICTED_PACKAGE_GATE governs nothing');
ok('UNRESTRICTED_PACKAGE_GATE is the ungoverned posture');

console.log(`\nPackage policy OK — ${passed} checks. ADR-215 gate is first-class in cross-q-context, both engines.`);
