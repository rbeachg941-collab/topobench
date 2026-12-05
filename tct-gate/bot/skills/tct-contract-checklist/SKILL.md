---
name: tct-contract-checklist
description: Walk a sealed cognitive transaction through the TCT lifecycle checklist — capture, resolve/seal, guard-first admit, mechanisms A–D, receipt, belief gate.
---

# TCT contract checklist

Use this when the user wants to review whether an agentic mutation path can meet TCT-S or TCT-C.

## 1. Capture

- [ ] Trusted mediation only: reasoner sees `I_J`, `K_J`, `View(J_obs)`, `Π_obs`.
- [ ] Every exposed operational value has a token in `J_obs`.
- [ ] “Current artifact” responses produce **both** content and selection tokens.
- [ ] `J_A_obs` holds observations only — no grant requests.

## 2. Resolve and seal

- [ ] Registry derives mandatory `Q_X^mand`; optional items only strengthen.
- [ ] `DepCovered(J_obs, Q_X)` holds before seal.
- [ ] Envelope binds `m_X`, `R_X`, `h_Atoms,X`, `r_Π,o`, `Π+`, `Q_X`, `D_X`, effect digest.
- [ ] Permanent `IdBind(id, h_X)`; `Γ_X` is **not** in the sealed payload.

## 3. Guard-first admit

- [ ] Complete non-ID guards acquired before protected reads.
- [ ] Unique `(id, h_X)` insertion realizes `g_id`.
- [ ] Under guards: resolve `Π_commit`, verify `ExecAllowed`, assemble grants/witnesses.
- [ ] `PlanCurrent` and `ProfileCurrent` exact; else abort and reseal.

## 4. Validate

**TCT-S:** `Π_commit = Π_obs` and `Faithful(δ)` for every `δ ∈ J_obs`.

**TCT-C:** joint `Compatible_X` over the simultaneous protected current vector (not per-token conjunction without a decomposition certificate).

## 5. Commit and reconcile

- [ ] Effect + receipt + grant-finalization outbox reach `d_i` in sealed `D_X` atomically.
- [ ] Idempotent finalize Reserved → Consumed.
- [ ] Belief activation only after durable receipt (no premature `ΔB`).
- [ ] COMPLETE⁺ / StrongSealComplete: SealDigestOK⁺ (canonical \(h_x\) excludes post-seal grants and \(\Pi_{commit}\)), WitnessedDepOK (gates {V, Au, Az, En, T}, no provenance-only witness), AuthorizedExact⁺ (producer ≠ issuer, \(d_{time} \le\) hold_until), TemporalOK⁺ as \(t_{min} \le s_{time} \le d_{time} \le\) hold_until \(\le t_{max}\) (hold_until < \(d_{time}\) fails), SemanticOK⁺ with `sameq(P_0,P_1)` and Admit_S or Admit_C, CurrentOKAll with \(\Pi_{commit}.guard\), ReceiptOK — not weak SealOK alone.

## Tool follow-ups

- Gaps in dependency discharge → `check_dep_covered`.
- Fence choice → `recommend_mechanism`.
- Scenario verdict → `simulate_admission`.
- COMPLETE⁺ law / scenario → `explain_complete_plus` / `simulate_complete_plus`.
- Anomaly naming → `classify_anomaly`.
