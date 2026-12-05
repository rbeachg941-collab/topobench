import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { simulateCompletePlus } from "../lib/tct";

const flag = (desc: string) => z.boolean().describe(desc);

export default defineTool({
  description:
    "Simulate COMPLETE+ / StrongSealComplete for envelope X_i: SealDigestOK+, WitnessedDepOK, AuthorizedExact+, TemporalOK+, SemanticOK+, CurrentOKAll, ReceiptOK. Weak SealOK∧EffectDigestOK alone is insufficient.",
  effect: "read",
  execution: "server",
  inputSchema: z.object({
    sealOk: flag(
      "Canonical h_x matches H(tct.envelope.v1) and is 64 hex. Envelope excludes post-seal grants and Π_commit so TCT-C recertification preserves h_x.",
    ),
    effectDigestOk: flag("effect_hash is 64 hex"),
    sealedEvidence: flag("sealedEvidence(P)"),
    mediatorSigVerify: flag(
      "Mediator HMAC ζ verifies over (id, h_x, objective, params, Π_obs, sameq, seal_epoch, dataset_id)",
    ),
    mediatorCoversDigests: flag(
      "ζ covers h_x, objective, params, Π_obs, and the round-trip sameq bit",
    ),
    depCovered: flag("DepCovered(J_obs, Q_X)"),
    everyDepHasAuthWitness: flag(
      "Every J_obs dependency has AuthWit attesting (e,h_i,ζ)",
    ),
    closingGatesWitnessed: flag(
      "Gates are exactly {V, Au, Az, En, T}, each bound to a material witness (non-empty digest, not provenance-only)",
    ),
    planOutranksGates: flag("P outranks gates G_i"),
    gatesDoNotRewritePlan: flag("Gates do not rewrite or post-hoc justify P"),
    depGraphIsDag: flag("Dependency graph IsDAG"),
    authorizedExactDomain: flag(
      "dom(mechanism-B grants) = required B ordinals; missing or extra B grants fail",
    ),
    everyGrantPPass: flag("Every mechanism-B grant has az_pass"),
    everyGrantTctBound: flag(
      "Each B grant binds plan ordinal, node_id, h_x, Q_x, dataset_id, effect_hash, a unique non-empty nonce, and d_time ≤ hold_until",
    ),
    producerAuthoritySeparated: flag(
      "Bound witness producer ≠ grant issuer for every mechanism-B grant",
    ),
    holdIntervalInsideBounds: flag("t_min ≤ s_time and hold_until ≤ t_max"),
    mechanismThroughHoldInterval: flag(
      "MechanismThroughD holds on [s_time, hold_until]",
    ),
    coordinationSafeOnInterval: flag(
      "coordinationSafe holds on the fenced interval",
    ),
    temporalPPassOnInterval: flag("PPass_T holds on [s_time, hold_until]"),
    receiptDeadlineConsistent: flag(
      "s_time ≤ d_time ≤ hold_until. Set false when hold_until < d_time (TOCTOU gap). The reversed check d ≤ d_i is not the law.",
    ),
    simultaneouslyFenced: flag(
      "All eight sources (intent, plan, profile, policy, grant, witness, runtime, clock) share one fence epoch",
    ).default(true),
    preMuHolds: flag("Pre_μ(σ_s⁻)"),
    preservesEffectiveProfile: flag("Preserves_Πeff(μ,σ_s⁻)"),
    objectiveBound: flag("ObjectiveBound(O,P)"),
    roundTripCanonSame: flag(
      "sameq(P_0,P_1): canonical JSON of the round-tripped plan equals the original",
    ),
    roundTripWitnessResult: flag("RT_W.result is true").default(true),
    profileAdmissionOk: flag(
      "Admit_S or Admit_C. TCT-S needs Canon(Π_commit)=Canon(Π_obs) and faithful tokens on every source. TCT-C needs a simultaneous fence and Compatible_X(h_x); Π_commit may differ without changing h_x.",
    ).default(true),
    semanticPPass: flag("PPass_V and PPass_En, both explicit"),
    currentOkAll: flag(
      "RegistryOK, Q_req=Q_x, profile_req=m_x, and ExecAllowed",
    ),
    commitGuard: flag("Π_commit.guard is true").default(true),
    atomicCurrentAtCommit: flag("AtomicCheckCommit of CurrentOKAll with ρ_i"),
    durableReceipt: flag("DurableReceipt_D(ρ_i,d_i)"),
    receiptBindsSealAndStates: flag(
      "Receipt binds node id, h_x, ζ, grant root, witness root, profile, both policy canons, effect hash, and non-empty pre/post state hashes; the durable event payload carries those fields",
    ),
    observedEffectWithoutReceipt: flag(
      "True if only ObservedEffect exists without ReceiptOK (forces REJECT)",
    ),
    provenanceOnlyWitness: flag(
      "True if any required-gate witness is provenance-only or has an empty digest (forces WitnessedDepOK failure)",
    ).default(false),
    activateRequested: flag(
      "Whether belief/effect activation is requested (needs ReceiptOK)",
    ).default(false),
  }),
  async execute(input) {
    return simulateCompletePlus(input);
  },
});
