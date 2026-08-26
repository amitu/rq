/**
 * The package gate — the pre-resolved input both require chains evaluate per `require()` (ADR-215).
 *
 * cross-q-context owns this as FIRST-CLASS engine input. The host computes the two terms — the
 * malicious-package denied names (ADR-087) and the org's effective package policy (ADR-214) — and
 * hands them to the engine, which enforces them by one synchronous lookup in the Developer and
 * Safe require chains alike. The engine keeps NO policy of its own: the decisions, including the
 * deliberately divergent offline postures (the denied-name list fails OPEN on cold start — the
 * availability of a known-bad list; the org policy fails CLOSED to its last-known value — a control
 * that lapses offline is not a control), stay with the host, because they are the host's to make.
 */
/**
 * The gate that refuses nothing — no denied names, no org policy. The correct value for a host with
 * no install pipeline and no policy cache (and the default for the lean `executeScript` path). It
 * is NOT the fallback for a policy fetch that failed — that falls back to the last-known policy,
 * host-side, never to this.
 */
export const UNRESTRICTED_PACKAGE_GATE = {
    deniedNames: [],
    policy: { choice: 'allow_all' },
};
