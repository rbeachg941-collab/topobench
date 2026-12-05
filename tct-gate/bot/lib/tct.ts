/**
 * Typed helpers for Taming Cognitive Transactions (TCT) from
 * "When AI Agents Commit: Cognitive Serializability Across Data,
 * Evidence, Policy, and Authority" (He & Yu, OpenKedge).
 *
 * These helpers encode paper-level decision rules for education and
 * design review. They are not a production admission gate.
 */

export type Profile = "S" | "C";
export type Mechanism = "A" | "B" | "C" | "D";
export type AnomalyKind =
  | "stale_snapshot_derivation"
  | "unfenced_evidence_drift"
  | "revoked_authority_commit"
  | "premature_belief_activation"
  | "joint_invariant_failure"
  | "envelope_integrity"
  | "unknown";

export type DischargeKind =
  | "self_stable"
  | "mechanism_a"
  | "covers_through_d";

export type DependencyTokenInput = {
  id: string;
  domain: "J_D" | "J_E" | "J_P" | "J_A_obs";
  kind: string;
  selfStable?: boolean;
  localA?: boolean;
  coveredByPlanItem?: boolean;
  mechanism?: Mechanism;
};

export type AdmissionScenario = {
  profile: Profile;
  sealOk: boolean;
  depCovered: boolean;
  planCurrent: boolean;
  profileCurrent: boolean;
  policyObsEqualsCommit: boolean;
  everyTokenFaithful: boolean;
  jointCompatible: boolean;
  mechanismsThroughD: boolean;
  authorizedExact: boolean;
  durableReceipt: boolean;
  beliefActivationRequested: boolean;
};

export type MechanismAdviceInput = {
  authoritativeStateInSameDbTxn: boolean;
  issuerCanReserveThroughDurability: boolean;
  serviceCanJoinAtomicCommit: boolean;
  hardRealtimeBoundsProved: boolean;
};

export function compareProfiles(profile?: Profile) {
  const strict = {
    id: "TCT-S" as const,
    name: "Strict Cognitive Serializability",
    claim:
      "Committed effects admit a serial order and a logical event s_i at which every mediated derivation value is unchanged.",
    checks: [
      "Database serial equivalence of registered effects",
      "Faithful(δ) for every token in J_obs at s_i (content and selection kept distinct)",
      "Canon(Π_commit) = Canon(Π_obs)",
      "Every Q_X item discharged through durability event d_i",
      "DepCovered and PlanCurrent hold",
    ],
    doesNotClaim:
      "Classical strict serializability / global wall-clock order over unrelated transactions",
  };
  const compatible = {
    id: "TCT-C" as const,
    name: "Effect-Compatible Cognitive Admission",
    claim:
      "After drift, the concrete effect may commit only if a registered joint predicate Φ accepts the simultaneously protected current dependency vector and current policy.",
    checks: [
      "Database serial position and event s_i",
      "Complete simultaneous witness vector under overlapping protection through d_i",
      "Compatible_X(X, S_J_obs(s), μ, Π_commit, t)",
      "DepCovered and PlanCurrent hold",
      "Mandatory Q_X discharged; no claim that original derivation is serialized",
    ],
    doesNotClaim:
      "Derivation faithfulness for the stochastic trajectory that proposed μ",
  };

  return {
    paper:
      "When AI Agents Commit: Cognitive Serializability Across Data, Evidence, Policy, and Authority",
    focus: profile ?? "both",
    strict,
    compatible,
    ruleOfThumb:
      profile === "S"
        ? "Use TCT-S when unjustified derivation history is unacceptable."
        : profile === "C"
          ? "Use TCT-C when the sealed effect may remain valid under updated inputs and a joint Φ exists."
          : "Prefer TCT-S for high-consequence mutations; use TCT-C only with an explicit joint recertifier and labeled guarantee.",
  };
}

export function classifyAnomaly(input: {
  description: string;
  domainHints?: Array<"sigma_D" | "J_E" | "J_P" | "J_A_obs" | "belief">;
}): {
  kind: AnomalyKind;
  domain: string;
  summary: string;
  fenceHint: string;
  paperSection: string;
} {
  const text = input.description.toLowerCase();
  const hints = new Set(input.domainHints ?? []);

  if (
    hints.has("belief") ||
    /belief|phantom|activate.*before.*receipt|outcome unknown/.test(text)
  ) {
    return {
      kind: "premature_belief_activation",
      domain: "B / epistemic",
      summary:
        "Belief delta activated without a durable receipt bound to the sealed envelope and durability domain.",
      fenceHint:
        "Gate belief activation on DurableReceipt_D(ρ, d); treat Outcome Unknown as unresolved until id-based query or retry.",
      paperSection: "§2.2 Premature belief activation; Def. 7; Thm. 3",
    };
  }

  if (
    hints.has("J_A_obs") ||
    /revok|expir.*approv|authority|capability.*withdraw|grant.*replay/.test(
      text,
    )
  ) {
    return {
      kind: "revoked_authority_commit",
      domain: "J_A_obs / Q_X",
      summary:
        "Derivation-time authority observation no longer holds through durability, or commit-time plan/grant discharge fails.",
      fenceHint:
        "Keep observations in J_A_obs; discharge mandatory obligations via post-seal Γ_X with mechanism B/C/D through d_i.",
      paperSection: "§2.2 Revoked-authority commit; Eq. 16; AuthorizedExact",
    };
  }

  if (
    hints.has("J_E") ||
    /certificate|artifact|issuer.*supersed|selection|applicab|revocation.*evidence/.test(
      text,
    )
  ) {
    return {
      kind: "unfenced_evidence_drift",
      domain: "J_E",
      summary:
        "Content bytes may remain hash-valid while selection/applicability changed; content immutability is not currentness.",
      fenceHint:
        "Capture both content and selection tokens; fence selection with mechanism A–D through d_i.",
      paperSection: "§2.2 Unfenced evidence drift; Def. 1 content vs selection",
    };
  }

  if (
    /exposure.*cap|joint|60.*45.*80|cross-dependenc/.test(text)
  ) {
    return {
      kind: "joint_invariant_failure",
      domain: "Φ / J_obs",
      summary:
        "Per-token approvals miss a cross-dependency invariant that only joint Φ can reject.",
      fenceHint:
        "Evaluate Compatible_X over the complete simultaneous vector; do not admit from independent token conjunction without a decomposition certificate.",
      paperSection: "§4 after Def. 6 (exposure/cap example); History 7",
    };
  }

  if (/envelope|digest|tamper|h_x|seal/.test(text)) {
    return {
      kind: "envelope_integrity",
      domain: "sealed envelope X",
      summary:
        "Envelope bytes, identity binding, or grant-to-envelope binding failed integrity checks.",
      fenceHint:
        "Recompute h_X; enforce IdBind(id, h_X); reject grants that do not bind the sealed envelope and target D_X.",
      paperSection: "Def. 3; Histories 8, 13, 16, 22",
    };
  }

  if (
    hints.has("sigma_D") ||
    hints.has("J_P") ||
    /inventory|row version|stale|snapshot|policy epoch|policy head|database/.test(
      text,
    )
  ) {
    return {
      kind: "stale_snapshot_derivation",
      domain: hints.has("J_P") ? "J_P" : "σ_D",
      summary:
        "Database or policy inputs changed after derivation; DBMS isolation alone does not serialize external/policy premises.",
      fenceHint:
        "Guard-first capture of registered footprint; TCT-S requires Faithful equality, TCT-C requires joint Φ under current protected state.",
      paperSection: "§2.1–2.2; Def. 5 / Def. 6",
    };
  }

  return {
    kind: "unknown",
    domain: "unclassified",
    summary:
      "Could not confidently map the scenario to a named paper anomaly; supply domainHints or more operational detail.",
    fenceHint:
      "Enumerate every mediated token in J_obs and ask whether each is self-stable, Mechanism A, or covered through d_i.",
    paperSection: "§2.2 Cross-State Anomalies; DepCovered",
  };
}

export function checkDepCovered(tokens: DependencyTokenInput[]): {
  ok: boolean;
  uncovered: string[];
  discharges: Array<{
    id: string;
    discharge: DischargeKind | "missing";
    detail: string;
  }>;
  formula: string;
} {
  const discharges = tokens.map((token) => {
    if (token.selfStable) {
      return {
        id: token.id,
        discharge: "self_stable" as const,
        detail: "Verified validity semantics prove the exact premise self-stable through durability.",
      };
    }
    if (token.localA) {
      return {
        id: token.id,
        discharge: "mechanism_a" as const,
        detail: "Registered co-transactional Mechanism A guard and writer discipline cover this dependency.",
      };
    }
    if (
      token.coveredByPlanItem &&
      token.mechanism &&
      ["B", "C", "D"].includes(token.mechanism)
    ) {
      return {
        id: token.id,
        discharge: "covers_through_d" as const,
        detail: `Plan item covers token through d_i via Mechanism ${token.mechanism}.`,
      };
    }
    return {
      id: token.id,
      discharge: "missing" as const,
      detail:
        "No SelfStable, LocalA, or CoversThroughD discharge; sealing/admission must reject.",
    };
  });

  const uncovered = discharges
    .filter((d) => d.discharge === "missing")
    .map((d) => d.id);

  return {
    ok: uncovered.length === 0 && tokens.length > 0,
    uncovered,
    discharges,
    formula:
      "DepCovered(J_obs, Q_X) ≡ ∀δ ∈ J_obs: SelfStable(δ) ∨ LocalA(δ, Q_X) ∨ ∃q ∈ Q_X: CoversThroughD(δ, q)",
  };
}

export function recommendMechanism(input: MechanismAdviceInput): {
  mechanism: Mechanism | "reject";
  rationale: string;
  notes: string[];
} {
  if (input.authoritativeStateInSameDbTxn) {
    return {
      mechanism: "A",
      rationale:
        "Authoritative validity state can share the database transaction and writer discipline.",
      notes: [
        "Caller cannot choose a weaker discharge than the registry selects.",
        "PostgreSQL prototype uses A for local protected state.",
      ],
    };
  }
  if (input.issuerCanReserveThroughDurability) {
    return {
      mechanism: "B",
      rationale:
        "Issuer can reserve an exact witnessed value through the target durability event but cannot join the DB commit.",
      notes: [
        "Grant must bind id, h_X, h_μ, h_Q_X, D_X, covered vector, witness, semantics, nonce.",
        "Timeouts / missing receipts do not release Reserved grants.",
      ],
    };
  }
  if (input.serviceCanJoinAtomicCommit) {
    return {
      mechanism: "C",
      rationale:
        "External service can participate in prepare/commit whose decision includes reaching d_i in D_X.",
      notes: [
        "Atomic participation supplies atomicity, not isolation.",
        "Participants still need serializable isolation or compatible reservation ordering.",
      ],
    };
  }
  if (input.hardRealtimeBoundsProved) {
    return {
      mechanism: "D",
      rationale:
        "Issuer guarantees validity over [ℓ⁻, ℓ⁺] with proved skew and enforced worst-case completion bound b.",
      notes: [
        "Sufficient check: ℓ⁻ + 2ε ≤ t_i ∧ t_i + b + 2ε ≤ ℓ⁺.",
        "statement_timeout or ordinary latency targets do not prove hard bounds.",
        "Default PostgreSQL realization does not rely on D.",
      ],
    };
  }
  return {
    mechanism: "reject",
    rationale:
      "No mechanism contract is satisfiable; fail closed rather than falling back to a weaker check.",
    notes: [
      "Failure to satisfy any mechanism's full contract causes rejection.",
      "Do not treat content digests or point observations as commit fences.",
    ],
  };
}

export function simulateAdmission(scenario: AdmissionScenario): {
  profile: Profile;
  admit: boolean;
  verdict: "STRICT_EXACT" | "JOINT_COMPATIBLE" | "REJECT";
  failedChecks: string[];
  beliefActivationAllowed: boolean;
  notes: string[];
} {
  const failedChecks: string[] = [];
  const baseChecks: Array<[boolean, string]> = [
    [scenario.sealOk, "SealOK / EffectDigestOK"],
    [scenario.depCovered, "DepCovered(J_obs, Q_X)"],
    [scenario.planCurrent, "PlanCurrent(Q_X, s)"],
    [scenario.profileCurrent, "ProfileCurrent(m_X, s)"],
    [scenario.mechanismsThroughD, "MechanismThroughD through d"],
    [scenario.authorizedExact, "AuthorizedExact for mechanism-B grants"],
  ];
  for (const [ok, name] of baseChecks) {
    if (!ok) failedChecks.push(name);
  }

  if (scenario.profile === "S") {
    if (!scenario.policyObsEqualsCommit) {
      failedChecks.push("Canon(Π_commit) = Canon(Π_obs)");
    }
    if (!scenario.everyTokenFaithful) {
      failedChecks.push("Faithful(δ) for every δ ∈ J_obs");
    }
  } else if (!scenario.jointCompatible) {
    failedChecks.push("Compatible_X joint recertifier over simultaneous vector");
  }

  const admit = failedChecks.length === 0;
  const beliefActivationAllowed =
    admit &&
    scenario.durableReceipt &&
    scenario.beliefActivationRequested;

  const notes: string[] = [];
  if (admit && scenario.profile === "C" && !scenario.everyTokenFaithful) {
    notes.push(
      "TCT-C may admit after dependency drift; this does not serialize the original derivation.",
    );
  }
  if (scenario.beliefActivationRequested && !scenario.durableReceipt) {
    notes.push(
      "Belief activation blocked: no durable receipt (Thm. 3 / no-premature activation).",
    );
  }
  if (!admit) {
    notes.push("Abort and reseal when plan/profile/current-policy mismatch.");
  }

  return {
    profile: scenario.profile,
    admit,
    verdict: !admit
      ? "REJECT"
      : scenario.profile === "S"
        ? "STRICT_EXACT"
        : "JOINT_COMPATIBLE",
    failedChecks,
    beliefActivationAllowed,
    notes,
  };
}

/**
 * Strengthened SEAL / COMPLETE⁺ law (StrongSealComplete).
 * Weak SealOK ∧ EffectDigestOK is necessary but not sufficient for completion.
 *
 * Executable reference: `python/tct_complete_plus.py`.
 * TemporalOK+ is t_min ≤ s_time ≤ d_time ≤ hold_until ≤ t_max.
 * hold_until < d_time is a TOCTOU gap. The reversed check d ≤ d_i is not the law.
 *
 * COMPLETE⁺(X_i) ⇔ StrongSealComplete(X_i)
 *   := SealDigestOK⁺ ∧ WitnessedDepOK ∧ AuthorizedExact⁺
 *      ∧ TemporalOK⁺ ∧ SemanticOK⁺ ∧ CurrentOKAll ∧ ReceiptOK
 */
export type CompletePlusScenario = {
  sealOk: boolean;
  effectDigestOk: boolean;
  sealedEvidence: boolean;
  mediatorSigVerify: boolean;
  mediatorCoversDigests: boolean;
  depCovered: boolean;
  everyDepHasAuthWitness: boolean;
  closingGatesWitnessed: boolean;
  planOutranksGates: boolean;
  gatesDoNotRewritePlan: boolean;
  depGraphIsDag: boolean;
  authorizedExactDomain: boolean;
  everyGrantPPass: boolean;
  everyGrantTctBound: boolean;
  producerAuthoritySeparated: boolean;
  holdIntervalInsideBounds: boolean;
  mechanismThroughHoldInterval: boolean;
  coordinationSafeOnInterval: boolean;
  temporalPPassOnInterval: boolean;
  receiptDeadlineConsistent: boolean;
  /** Eight sources share one fence epoch. Omitted means true. */
  simultaneouslyFenced?: boolean;
  preMuHolds: boolean;
  preservesEffectiveProfile: boolean;
  objectiveBound: boolean;
  roundTripCanonSame: boolean;
  /** RT_W.result. Omitted means true. */
  roundTripWitnessResult?: boolean;
  /**
   * Admit_S or Admit_C. TCT-S needs equal policy canons and faithful
   * tokens. TCT-C needs a fence and Compatible_X(h_x). Omitted means true.
   */
  profileAdmissionOk?: boolean;
  semanticPPass: boolean;
  currentOkAll: boolean;
  /** Π_commit.guard. Omitted means true. */
  commitGuard?: boolean;
  atomicCurrentAtCommit: boolean;
  durableReceipt: boolean;
  receiptBindsSealAndStates: boolean;
  observedEffectWithoutReceipt: boolean;
  /** Provenance-only or empty digest on a required gate. Omitted means false. */
  provenanceOnlyWitness?: boolean;
  activateRequested: boolean;
};

export type CompletePlusConjunct =
  | "SealDigestOK+"
  | "WitnessedDepOK"
  | "AuthorizedExact+"
  | "TemporalOK+"
  | "SemanticOK+"
  | "CurrentOKAll"
  | "ReceiptOK";

export const COMPLETE_PLUS_LAW = {
  name: "COMPLETE+ / StrongSealComplete",
  equivalence: "COMPLETE+(X_i) ⇔ StrongSealComplete(X_i)",
  weakInsufficient: "SealOK(X) ∧ EffectDigestOK(X) alone is not COMPLETE+",
  conjuncts: [
    {
      id: "SealDigestOK+" as const,
      means:
        "h_x is the 64-hex digest H(tct.envelope.v1) over id, objective, params, Q_x, required B ordinals, m_x, Π_obs, round-trip, t bounds, dataset_id, effect_hash, seal_epoch, nonce, parent linkage, and payload. effect_hash is 64 hex. Mediator MAC ζ verifies over (id, h_x, objective, params, Π_obs, sameq, seal_epoch, dataset_id). Post-seal grants and Π_commit are excluded, so TCT-C recertification preserves h_x.",
    },
    {
      id: "WitnessedDepOK" as const,
      means:
        "Gate binding is exactly {V, Au, Az, En, T}. Each gate binds a material witness: non-empty digest and not provenance-only. Witness-store root matches. Also DepCovered, P ≻ G_i, gates do not rewrite P, and IsDAG(G_dep).",
    },
    {
      id: "AuthorizedExact+" as const,
      means:
        "dom(mechanism-B grants) = required B ordinals (missing or extra B grants fail) ∧ each grant az_pass ∧ binds plan ordinal, node_id, h_x, Q_x, dataset_id, effect_hash, and a unique non-empty (issuer, nonce) ∧ bound witness is material ∧ witness.producer ≠ grant.issuer ∧ d_time ≤ hold_until",
    },
    {
      id: "TemporalOK+" as const,
      means:
        "t_min ≤ s_time ≤ d_time ≤ hold_until ≤ t_max ∧ coordinationSafe ∧ eight sources (intent, plan, profile, policy, grant, witness, runtime, clock) share one fence epoch ∧ MechanismThroughD and PPass_T on [s_time, hold_until]. hold_until < d_time is a TOCTOU gap and fails. The reversed check d ≤ d_i is not the law.",
    },
    {
      id: "SemanticOK+" as const,
      means:
        "Non-vacuous ObjectiveBound ∧ sameq(P_0,P_1) canonical JSON ∧ RT_W.result ∧ Pre_μ ∧ Preserves ∧ PPass_V ∧ PPass_En ∧ (Admit_S ∨ Admit_C). Admit_S: profile S, Canon(Π_commit)=Canon(Π_obs)=state policy, every eight-source token faithful. Admit_C: profile C, simultaneous fence, Compatible_X(h_x). TCT-C may change Π_commit without changing h_x.",
    },
    {
      id: "CurrentOKAll" as const,
      means:
        "RegistryOK ∧ Q_req = Q_x ∧ profile_req = m_x ∧ Π_commit.guard ∧ ExecAllowed; revoke or diverge means not current. Atomic co-commit of that check remains a caller-asserted fence.",
    },
    {
      id: "ReceiptOK" as const,
      means:
        "Durable event id and dataset match the receipt and the node. Receipt binds node id, h_x, mediator ζ, grant root, witness root, profile, both policy canons, effect hash, and non-empty pre/post state hashes. Observed effect hashes to effect_hash and the event payload carries those receipt fields. ObservedEffect without that binding is not COMPLETE+. Activate ⇒ ReceiptOK.",
    },
  ],
  activationRule: "Activate(X_i) ⇒ ReceiptOK(X_i)",
  safety:
    "□(COMPLETE+(X_i) ⇒ SealDigestOK+ ∧ WitnessedDepOK ∧ AuthorizedExact+ ∧ TemporalOK+ ∧ SemanticOK+ ∧ CurrentOKAll ∧ ReceiptOK)",
  conditionalLiveness:
    "□(CoreOK ∧ Submitted(ρ_i) ∧ Fair(D_Xi) ∧ NoRevocation_[s,d_i] ⇒ ◇_≤d_i COMPLETE+(X_i))",
} as const;

export function explainCompletePlusLaw() {
  return {
    ...COMPLETE_PLUS_LAW,
    formula:
      "COMPLETE+(X_i) ⇔ SealDigestOK+ ∧ WitnessedDepOK ∧ AuthorizedExact+ ∧ TemporalOK+ ∧ SemanticOK+ ∧ CurrentOKAll ∧ DurableReceipt_D(ρ_i,d_i)",
    note:
      "Boolean design-review encoding aligned with python/tct_complete_plus.py, which is the executable verifier (digests, mediator MAC, grants, hierarchy, seals). hold_until < d_time fails TemporalOK+.",
  };
}

export function simulateCompletePlus(scenario: CompletePlusScenario): {
  completePlus: boolean;
  verdict: "COMPLETE+" | "REJECT";
  failedConjuncts: CompletePlusConjunct[];
  failedAtoms: string[];
  activationAllowed: boolean;
  notes: string[];
} {
  const failedAtoms: string[] = [];
  const failedConjuncts: CompletePlusConjunct[] = [];
  const simultaneouslyFenced = scenario.simultaneouslyFenced !== false;
  const roundTripWitnessResult = scenario.roundTripWitnessResult !== false;
  const profileAdmissionOk = scenario.profileAdmissionOk !== false;
  const commitGuard = scenario.commitGuard !== false;
  const provenanceOnlyWitness = scenario.provenanceOnlyWitness === true;

  const sealAtoms: Array<[boolean, string]> = [
    [scenario.sealOk, "SealOK(X_i)"],
    [scenario.effectDigestOk, "EffectDigestOK(X_i)"],
    [scenario.sealedEvidence, "sealedEvidence(P)"],
    [scenario.mediatorSigVerify, "Verify_M(ζ)"],
    [scenario.mediatorCoversDigests, "Covers(ζ, h_i, O, P, Π_obs, RT)"],
  ];
  for (const [ok, name] of sealAtoms) if (!ok) failedAtoms.push(name);
  if (sealAtoms.some(([ok]) => !ok)) failedConjuncts.push("SealDigestOK+");

  const witAtoms: Array<[boolean, string]> = [
    [scenario.depCovered, "DepCovered(J_obs, Q_X)"],
    [scenario.everyDepHasAuthWitness, "∀e∈J_obs ∃w AuthWit(w)∧attests(w,e,h_i,ζ)"],
    [
      scenario.closingGatesWitnessed,
      "closing gates supported by AuthWit bound to P,h_i,ζ",
    ],
    [scenario.planOutranksGates, "P ≻ G_i (plan outranks gates)"],
    [scenario.gatesDoNotRewritePlan, "G_i ↛ P (gates do not rewrite plan)"],
    [scenario.depGraphIsDag, "IsDAG(G_dep)"],
  ];
  for (const [ok, name] of witAtoms) if (!ok) failedAtoms.push(name);
  if (witAtoms.some(([ok]) => !ok)) failedConjuncts.push("WitnessedDepOK");
  if (provenanceOnlyWitness) {
    failedAtoms.push(
      "provenance-only or empty-digest witness on a required gate {V, Au, Az, En, T}",
    );
    if (!failedConjuncts.includes("WitnessedDepOK")) {
      failedConjuncts.push("WitnessedDepOK");
    }
  }

  const authAtoms: Array<[boolean, string]> = [
    [scenario.authorizedExactDomain, "dom(Γ_X) = ord(Q_X^B)"],
    [scenario.everyGrantPPass, "∀j PPass_Az(Γ_X(j))"],
    [scenario.everyGrantTctBound, "∀j TCTBound(Γ_X(j), j, P, h_i, ζ)"],
    [
      scenario.producerAuthoritySeparated,
      "∀j Producer(p_j) ≠ AuthorityGrant(p_j)",
    ],
  ];
  for (const [ok, name] of authAtoms) if (!ok) failedAtoms.push(name);
  if (authAtoms.some(([ok]) => !ok)) failedConjuncts.push("AuthorizedExact+");

  const temporalAtoms: Array<[boolean, string]> = [
    [
      scenario.holdIntervalInsideBounds,
      "t_min ≤ s_time and hold_until ≤ t_max",
    ],
    [
      scenario.mechanismThroughHoldInterval,
      "MechanismThroughD on [s_time, hold_until]",
    ],
    [
      scenario.coordinationSafeOnInterval,
      "coordinationSafe on the fenced interval",
    ],
    [
      scenario.temporalPPassOnInterval,
      "PPass_T on [s_time, hold_until]",
    ],
    [
      scenario.receiptDeadlineConsistent,
      "s_time ≤ d_time ≤ hold_until (hold_until < d_time is a TOCTOU gap)",
    ],
    [
      simultaneouslyFenced,
      "eight sources share one fence epoch (intent, plan, profile, policy, grant, witness, runtime, clock)",
    ],
  ];
  for (const [ok, name] of temporalAtoms) if (!ok) failedAtoms.push(name);
  if (temporalAtoms.some(([ok]) => !ok)) failedConjuncts.push("TemporalOK+");

  const semanticAtoms: Array<[boolean, string]> = [
    [scenario.preMuHolds, "Pre_μ(σ_s⁻)"],
    [scenario.preservesEffectiveProfile, "Preserves_Πeff(μ,σ_s⁻)"],
    [scenario.objectiveBound, "ObjectiveBound(O,P)"],
    [
      scenario.roundTripCanonSame,
      "H := sameq(P_0,P_1) canonical JSON equality",
    ],
    [roundTripWitnessResult, "RT_W.result"],
    [
      profileAdmissionOk,
      "Admit_S (equal policy canons, faithful tokens) or Admit_C (fenced Compatible_X(h_x))",
    ],
    [scenario.semanticPPass, "PPass_V ∧ PPass_En"],
  ];
  for (const [ok, name] of semanticAtoms) if (!ok) failedAtoms.push(name);
  if (semanticAtoms.some(([ok]) => !ok)) failedConjuncts.push("SemanticOK+");

  const currentAtoms: Array<[boolean, string]> = [
    [
      scenario.currentOkAll,
      "CurrentOKAll: RegistryOK ∧ Q_req=Q_x ∧ profile_req=m_x ∧ ExecAllowed",
    ],
    [commitGuard, "Π_commit.guard is true"],
    [
      scenario.atomicCurrentAtCommit,
      "AtomicCheckCommit_D(CurrentOKAll, ρ_i)",
    ],
  ];
  for (const [ok, name] of currentAtoms) if (!ok) failedAtoms.push(name);
  if (currentAtoms.some(([ok]) => !ok)) failedConjuncts.push("CurrentOKAll");

  const receiptAtoms: Array<[boolean, string]> = [
    [scenario.durableReceipt, "DurableReceipt_D(ρ_i, d_i)"],
    [
      scenario.receiptBindsSealAndStates,
      "Binds(ρ_i, h_i, ζ, σ_s⁻, σ_d, result)",
    ],
  ];
  for (const [ok, name] of receiptAtoms) if (!ok) failedAtoms.push(name);
  if (receiptAtoms.some(([ok]) => !ok)) failedConjuncts.push("ReceiptOK");

  if (scenario.observedEffectWithoutReceipt) {
    failedAtoms.push(
      "ObservedEffect ∧ ¬ReceiptOK ⇒ ¬COMPLETE+ (observation is not completion)",
    );
    if (!failedConjuncts.includes("ReceiptOK")) {
      failedConjuncts.push("ReceiptOK");
    }
  }

  const completePlus = failedConjuncts.length === 0;
  const activationAllowed =
    completePlus && scenario.activateRequested && scenario.durableReceipt;

  const notes: string[] = [
    "Weak SealOK ∧ EffectDigestOK is necessary but not sufficient for COMPLETE+.",
    "Gates {V, Au, Az, En, T} cannot close on bare booleans or provenance-only witnesses.",
    "TemporalOK+ requires t_min ≤ s_time ≤ d_time ≤ hold_until ≤ t_max. hold_until < d_time fails.",
    "h_x excludes post-seal grants and Π_commit, so TCT-C policy drift preserves h_x. TCT-S still requires equal policy canons.",
    "Activate(X_i) ⇒ ReceiptOK(X_i); the durable receipt binds h_x, ζ, grant and witness roots, and states.",
  ];
  if (scenario.activateRequested && !scenario.durableReceipt) {
    notes.push("Activation blocked: no durable co-commit receipt ρ_i.");
  }
  if (!completePlus) {
    notes.push("Fail closed; reseal with canonical digests h_i under mediator ζ.");
  }

  return {
    completePlus,
    verdict: completePlus ? "COMPLETE+" : "REJECT",
    failedConjuncts,
    failedAtoms,
    activationAllowed,
    notes,
  };
}

export function allCompletePlusFlagsTrue(
  overrides: Partial<CompletePlusScenario> = {},
): CompletePlusScenario {
  return {
    sealOk: true,
    effectDigestOk: true,
    sealedEvidence: true,
    mediatorSigVerify: true,
    mediatorCoversDigests: true,
    depCovered: true,
    everyDepHasAuthWitness: true,
    closingGatesWitnessed: true,
    planOutranksGates: true,
    gatesDoNotRewritePlan: true,
    depGraphIsDag: true,
    authorizedExactDomain: true,
    everyGrantPPass: true,
    everyGrantTctBound: true,
    producerAuthoritySeparated: true,
    holdIntervalInsideBounds: true,
    mechanismThroughHoldInterval: true,
    coordinationSafeOnInterval: true,
    temporalPPassOnInterval: true,
    receiptDeadlineConsistent: true,
    simultaneouslyFenced: true,
    preMuHolds: true,
    preservesEffectiveProfile: true,
    objectiveBound: true,
    roundTripCanonSame: true,
    roundTripWitnessResult: true,
    profileAdmissionOk: true,
    semanticPPass: true,
    currentOkAll: true,
    commitGuard: true,
    atomicCurrentAtCommit: true,
    durableReceipt: true,
    receiptBindsSealAndStates: true,
    observedEffectWithoutReceipt: false,
    provenanceOnlyWitness: false,
    activateRequested: false,
    ...overrides,
  };
}

export const FALSIFICATION_HISTORIES = [
  {
    id: 1,
    title: "Registered DB dependency changes after derivation",
    expected: "S rejects; C recertifies only if joint Φ holds",
  },
  {
    id: 2,
    title: "Artifact bytes static, issuer supersedes selection",
    expected: "S rejects selection mismatch; C only if Φ permits",
  },
  {
    id: 3,
    title: "Policy head changes after derivation",
    expected: "S rejects Π_commit ≠ Π_obs; C may admit under current policy",
  },
  {
    id: 4,
    title: "Authority revoked/expired before commit",
    expected: "S/C reject unless current authority still discharges Q_X",
  },
  {
    id: 5,
    title: "Reasoner omits mediated input from proposal",
    expected: "Proxy-captured J_obs cannot be truncated by untrusted reasoner",
  },
  {
    id: 6,
    title: "Point observation carries future expiry only",
    expected: "Reject: expiry alone is not a commit-spanning fence",
  },
  {
    id: 7,
    title: "Amount 60; exposure 20→45, cap 100→80",
    expected: "S rejects drift; C admits iff 60+45≤80 jointly",
  },
] as const;

export type RelatedSystemId =
  | "tct"
  | "emilia"
  | "proof_or_stop"
  | "poe"
  | "gate_framework"
  | "sophia_envelope"
  | "valp"
  | "architects_of_intent"
  | "algebraic_governed_execution"
  | "asi_lean_envelope";

export type RelatedSystemProfile = {
  name: string;
  citation: string;
  unitOfControl: string;
  primaryQuestion: string;
  bindsAuthorization: boolean;
  bindsEffect: boolean;
  bindsReplayOrReceipt: boolean;
  fencesThroughDurability: boolean;
  treatsAgentAsClaim: boolean;
  distinctLifecycleStates: string[];
  overlapsWithTct: string[];
  differsFromTct: string[];
};

export type RelatedWorkLens =
  | "authorization"
  | "effect"
  | "receipt"
  | "vs_tct"
  | "overview";

export const RELATED_SYSTEMS: Record<RelatedSystemId, RelatedSystemProfile> = {
  tct: {
    name: "TCT (Cognitive Serializability)",
    citation:
      "He & Yu, When AI Agents Commit (arXiv:2609.20261), OpenKedge",
    unitOfControl: "Sealed cognitive envelope + admit/commit gate",
    primaryQuestion:
      "Was there a common logical point where every mediated derivation premise and the durable effect were jointly valid?",
    bindsAuthorization: true,
    bindsEffect: true,
    bindsReplayOrReceipt: true,
    fencesThroughDurability: true,
    treatsAgentAsClaim: true,
    distinctLifecycleStates: [
      "sealed",
      "guarded",
      "admitted (S or C)",
      "durable receipt",
      "belief reconcile",
    ],
    overlapsWithTct: ["self"],
    differsFromTct: [],
  },
  emilia: {
    name: "EMILIA Protocol",
    citation:
      "Schrock, draft-schrock-ep-architecture-03 (IETF individual I-D)",
    unitOfControl:
      "CAID + AEC + AEB for cross-domain consequential actions",
    primaryQuestion:
      "Can a later relying party verify identity, delegation, evidence satisfaction, local authorization, durable consumption, invocation, and outcome as separate facts?",
    bindsAuthorization: true,
    bindsEffect: true,
    bindsReplayOrReceipt: true,
    fencesThroughDurability: true,
    treatsAgentAsClaim: true,
    distinctLifecycleStates: [
      "VERIFIED",
      "MATCH",
      "SATISFIED",
      "AUTHORIZED",
      "RESERVED/CONSUMED",
      "INVOKED",
      "EXECUTED/FAILED/INDETERMINATE",
      "RECONCILED",
    ],
    overlapsWithTct: [
      "Category collapse banned (valid signature ≠ authority)",
      "Durable reserve/consume before provider entry",
      "INDETERMINATE retained after uncertain outcomes",
      "Receipt/outcome evidence distinct from authorization",
    ],
    differsFromTct: [
      "Cross-domain delayed-review evidence architecture, not DBMS lock-point serializability",
      "Does not define TCT-S Faithful derivation equality vs TCT-C joint Φ",
      "Focus on portable relying-party evidence, not PostgreSQL guard-first 2PL",
    ],
  },
  proof_or_stop: {
    name: "Proof-or-Stop Lifecycle Control",
    citation:
      "Huang et al., Proof-or-Stop (arXiv:2607.14890), autonomous coding lifecycles",
    unitOfControl: "Lifecycle claim → evidence → gate → phase transition",
    primaryQuestion:
      "May a coding-lifecycle claim (reviewed/tested/done) advance only on fresh tracked-source-state-bound evidence?",
    bindsAuthorization: false,
    bindsEffect: false,
    bindsReplayOrReceipt: true,
    fencesThroughDurability: false,
    treatsAgentAsClaim: true,
    distinctLifecycleStates: [
      "claim",
      "admissible evidence",
      "advance",
      "repair/degrade/escalate/stop",
    ],
    overlapsWithTct: [
      "Agent output is a claim, not state",
      "Self-report cannot satisfy a gate",
      "Freshness binding defeats stale green status",
    ],
    differsFromTct: [
      "Software lifecycle phases, not DB/evidence/policy/authority mutation fences",
      "materialHash/headHash story binding rather than DepCovered + Mechanisms A–D",
      "No Cognitive Serializability / effect-compatible profiles",
    ],
  },
  poe: {
    name: "Proof of Execution (PoE)",
    citation:
      "Rhodes & Kang, Proof of Execution (arXiv:2607.05397), AlphaBitCore",
    unitOfControl: "PoE(C,T,R) over contract + ECES + replay context; EAC attestation",
    primaryQuestion:
      "Was each effectful step authorized under contract, path-compliant, deny-side null, history-integral, and replayable?",
    bindsAuthorization: true,
    bindsEffect: true,
    bindsReplayOrReceipt: true,
    fencesThroughDurability: true,
    treatsAgentAsClaim: true,
    distinctLifecycleStates: [
      "contract",
      "Gateway allow/deny",
      "effect",
      "sealed ECES",
      "PoE=1 → EAC",
    ],
    overlapsWithTct: [
      "Authorization ≠ effect ≠ outcome",
      "Null effect on deny",
      "Tamper-evident sealed history + receipts",
      "Uncertain outcomes not silently executable",
    ],
    differsFromTct: [
      "Runtime verification / PEM planes, not TCT lock-point cognitive serializability",
      "Focus on planner containment via Gateway+Effector, not typed dependency tokens J_obs",
      "Replay context R vs ESR belief reconciliation",
    ],
  },
  gate_framework: {
    name: "GATE Governance & Evidence Spec",
    citation: "GATE Framework 1.1.1 governance and evidence specification",
    unitOfControl: "Gate-state commits + operational evidence artifacts in VCS",
    primaryQuestion:
      "Is every governance claim backed by a sequenced, immutable sandbox/runtime evidence artifact?",
    bindsAuthorization: true,
    bindsEffect: false,
    bindsReplayOrReceipt: true,
    fencesThroughDurability: false,
    treatsAgentAsClaim: true,
    distinctLifecycleStates: [
      "GATE-1/2/3 pass",
      "rejection",
      "override/break-glass",
    ],
    overlapsWithTct: [
      "Evidence required for claims",
      "Chain-of-custody / invalidation on contract change",
      "Override path labeled, not silent",
    ],
    differsFromTct: [
      "SDLC/governance mapping (ISO/SOC/AI Act), not agentic DBMS commit fences",
      "Git-as-ledger evidence, not sealed Q_X grants through durability",
    ],
  },
  sophia_envelope: {
    name: "Sophia evidence envelopes & action gate",
    citation: "state-layer.ai / Sophia evidence envelope action gate",
    unitOfControl: "Immutable evidence envelope → admit/refuse → atomic outbox",
    primaryQuestion:
      "Can a consequential action be admitted only when claim, actor, authority, evidence, and delivered context are envelope-bound and independently verified?",
    bindsAuthorization: true,
    bindsEffect: true,
    bindsReplayOrReceipt: true,
    fencesThroughDurability: true,
    treatsAgentAsClaim: true,
    distinctLifecycleStates: [
      "prepared draft",
      "admitted/refused",
      "outbox dispatch",
      "independently verified terminal",
    ],
    overlapsWithTct: [
      "Agent assertion ≠ proof",
      "Authority never accepted from the agent",
      "Atomic decision+outbox; refuse leaves no half-commit",
      "Currency/contradiction updates without erasure",
    ],
    differsFromTct: [
      "Product coordination/action gate, not formal TCT-S/TCT-C theorems",
      "Nine named checks over product state, not DepCovered/Faithful/Φ",
    ],
  },
  valp: {
    name: "Visible Agent Loop Protocol (VALP)",
    citation: "Visible-Agent-Loop-Protocol SPEC.md v0.2.0-draft",
    unitOfControl: "Visible dispatch/receipt/evidence gates for multi-agent work",
    primaryQuestion:
      "When an agent claims done, what visible receipts and expected evidence make that claim trustworthy?",
    bindsAuthorization: true,
    bindsEffect: false,
    bindsReplayOrReceipt: true,
    fencesThroughDurability: false,
    treatsAgentAsClaim: true,
    distinctLifecycleStates: [
      "intake",
      "route",
      "dispatch",
      "execute",
      "review",
      "record",
      "done/blocked",
    ],
    overlapsWithTct: [
      "Runtime completed ≠ evidence gate satisfied",
      "Receipts append-only; expected evidence required",
      "Approval/high-risk stops explicit",
    ],
    differsFromTct: [
      "Coordination/visibility protocol for multi-agent loops",
      "Not a DB serializability + external-validity fence model",
    ],
  },
  architects_of_intent: {
    name: "Architects of Intent (Appendix C)",
    citation: "architectsofintent.com Appendix C protocol and object model",
    unitOfControl:
      "Bound Mission → Activation → Run Record → terminal → Admission/Adoption",
    primaryQuestion:
      "How do artifact history, evidence, and authority stay separate through closure before consequence?",
    bindsAuthorization: true,
    bindsEffect: true,
    bindsReplayOrReceipt: true,
    fencesThroughDurability: false,
    treatsAgentAsClaim: true,
    distinctLifecycleStates: [
      "proposal",
      "binding",
      "activation",
      "run record",
      "terminal",
      "admission/adoption",
    ],
    overlapsWithTct: [
      "Support/evidence ≠ external authority",
      "complete ≠ admitted",
      "Sealed history not reopened by later decisions",
    ],
    differsFromTct: [
      "Mission/terrain authority model, not cognitive serializability of stochastic derivation",
    ],
  },
  algebraic_governed_execution: {
    name: "Algebraic Governed Execution",
    citation:
      "Draft / community notes on algebraic governed execution for agent side effects",
    unitOfControl:
      "Algebraic effect boundaries + governance predicates over permitted mutations",
    primaryQuestion:
      "Can every side effect be typed as a governed algebraic operation that is admitted only under an explicit policy algebra?",
    bindsAuthorization: true,
    bindsEffect: true,
    bindsReplayOrReceipt: false,
    fencesThroughDurability: false,
    treatsAgentAsClaim: true,
    distinctLifecycleStates: [
      "declare effect",
      "govern/admit",
      "execute",
      "observe",
    ],
    overlapsWithTct: [
      "Effect is first-class and governed, not free-form tool I/O",
      "Policy predicates sit outside the stochastic planner",
    ],
    differsFromTct: [
      "Algebra/effect-system framing, not Faithful vs Φ profiles or Mechanisms A–D",
      "Usually lacks durability-spanning grant discharge and DepCovered",
    ],
  },
  asi_lean_envelope: {
    name: "ASI Stack Lean envelope",
    citation:
      "ASI Stack Lean envelope / proof-carrying agent action drafts (community stack notes)",
    unitOfControl:
      "Lean-checked envelope binding claims, evidence refs, and permitted action",
    primaryQuestion:
      "Can a consequential agent action carry a machine-checkable Lean envelope that a gate verifies before commit?",
    bindsAuthorization: true,
    bindsEffect: true,
    bindsReplayOrReceipt: true,
    fencesThroughDurability: false,
    treatsAgentAsClaim: true,
    distinctLifecycleStates: [
      "envelope construct",
      "Lean check",
      "gate accept/reject",
      "act",
    ],
    overlapsWithTct: [
      "Sealed envelope before consequence",
      "Machine-checkable claims rather than free-text agent narration",
    ],
    differsFromTct: [
      "Formal-methods / proof artifact focus, not DBMS lock-point Cognitive Serializability",
      "Does not define TCT-S derivation equality vs TCT-C joint recertification",
    ],
  },
};

export type RelatedSystemView = {
  id: RelatedSystemId;
  name: string;
  citation: string;
  unitOfControl: string;
  primaryQuestion: string;
  bindsAuthorization?: boolean;
  bindsEffect?: boolean;
  bindsReplayOrReceipt?: boolean;
  fencesThroughDurability?: boolean;
  treatsAgentAsClaim?: boolean;
  distinctLifecycleStates?: string[];
  overlapsWithTct?: string[];
  differsFromTct?: string[];
  note?: string;
};

function projectRelatedSystem(
  id: RelatedSystemId,
  lens: RelatedWorkLens,
): RelatedSystemView {
  const s = RELATED_SYSTEMS[id];
  const base: RelatedSystemView = {
    id,
    name: s.name,
    citation: s.citation,
    unitOfControl: s.unitOfControl,
    primaryQuestion: s.primaryQuestion,
  };

  if (lens === "authorization") {
    return {
      ...base,
      bindsAuthorization: s.bindsAuthorization,
      treatsAgentAsClaim: s.treatsAgentAsClaim,
      note: s.bindsAuthorization
        ? "Separates agent claim from external authority / admission."
        : "Primarily evidence/lifecycle gating; authorization binding is weak or out of scope.",
    };
  }
  if (lens === "effect") {
    return {
      ...base,
      bindsEffect: s.bindsEffect,
      fencesThroughDurability: s.fencesThroughDurability,
      note: s.bindsEffect
        ? "Treats effect admission as distinct from planner narration."
        : "Focuses on claims/evidence visibility more than effect fencing.",
    };
  }
  if (lens === "receipt") {
    return {
      ...base,
      bindsReplayOrReceipt: s.bindsReplayOrReceipt,
      distinctLifecycleStates: [...s.distinctLifecycleStates],
      note: s.bindsReplayOrReceipt
        ? "Requires durable receipt/replay or append-only evidence after consequence."
        : "Receipt/replay is not a primary control surface.",
    };
  }
  if (lens === "vs_tct") {
    return {
      ...base,
      overlapsWithTct: [...s.overlapsWithTct],
      differsFromTct: [...s.differsFromTct],
      treatsAgentAsClaim: s.treatsAgentAsClaim,
      fencesThroughDurability: s.fencesThroughDurability,
    };
  }
  return {
    id,
    name: s.name,
    citation: s.citation,
    unitOfControl: s.unitOfControl,
    primaryQuestion: s.primaryQuestion,
    bindsAuthorization: s.bindsAuthorization,
    bindsEffect: s.bindsEffect,
    bindsReplayOrReceipt: s.bindsReplayOrReceipt,
    fencesThroughDurability: s.fencesThroughDurability,
    treatsAgentAsClaim: s.treatsAgentAsClaim,
    distinctLifecycleStates: [...s.distinctLifecycleStates],
    overlapsWithTct: [...s.overlapsWithTct],
    differsFromTct: [...s.differsFromTct],
  };
}

export type RelatedWorkComparison = {
  lens: RelatedWorkLens;
  systems: RelatedSystemView[];
  sharedPattern: string;
  tctUnique: string;
  compositionRule: string;
  caution: string;
};

export function compareRelatedWork(input: {
  systems?: RelatedSystemId[];
  lens?: RelatedWorkLens;
}): RelatedWorkComparison {
  const lens: RelatedWorkLens = input.lens ?? "overview";
  const ids = input.systems?.length
    ? input.systems
    : (Object.keys(RELATED_SYSTEMS) as RelatedSystemId[]);
  const systems = ids.map((id) => projectRelatedSystem(id, lens));
  return {
    lens,
    systems,
    sharedPattern:
      "Across these systems, category collapse is the common failure: valid signature, green status, or agent narration is not authority, effect, or outcome. Most require durable fencing before consequence and retain uncertainty rather than inventing success.",
    tctUnique:
      "TCT uniquely states Cognitive Serializability (TCT-S) vs Effect-Compatible Admission (TCT-C), typed content vs selection tokens, DepCovered discharge, Mechanisms A–D through sealed durability, and a lock-point serializability theorem for guard-first PostgreSQL admission.",
    compositionRule:
      "Compose rather than collapse: EMILIA/PoE/Sophia strengthen portable evidence and effect boundaries; Proof-or-Stop/GATE/VALP/ASI Lean strengthen lifecycle claim admission; none replaces TCT’s typed dependency + lock-point theorems unless their contract implements the complete TCT predicates.",
    caution:
      "Comparisons are design-review summaries of published drafts/papers; they are not interoperability claims or endorsements of deployment maturity.",
  };
}
