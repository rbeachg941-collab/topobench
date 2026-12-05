#!/usr/bin/env node
/**
 * Credential-free proof that TCT decision tools return the pinned verdicts
 * the evals gate on. Does not spend model credits.
 *
 *   node scripts/proof-tools.mjs
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function extractJsonObject(text) {
  const start = text.lastIndexOf("\n{") >= 0 ? text.lastIndexOf("\n{") + 1 : text.indexOf("{");
  if (start < 0) throw new Error("no JSON object in tool output");
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return JSON.parse(text.slice(start, i + 1));
    }
  }
  throw new Error("unterminated JSON object in tool output");
}

function toolCall(name, input) {
  const r = spawnSync(
    "npx",
    [
      "--yes",
      "@grok/agent-sdk@0.7.7",
      "tool",
      "call",
      name,
      "--dir",
      dir,
      "--input",
      JSON.stringify(input),
      "--json",
    ],
    { encoding: "utf8", cwd: dir },
  );
  const blob = `${r.stdout || ""}\n${r.stderr || ""}`;
  if (r.status !== 0) {
    throw new Error(`${name} exited ${r.status}: ${blob.slice(0, 800)}`);
  }
  const parsed = extractJsonObject(r.stdout || "");
  if (parsed.isError) {
    throw new Error(`${name} isError: ${JSON.stringify(parsed)}`);
  }
  if (!parsed.result) throw new Error(`${name}: missing result field`);
  return parsed.result;
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const cases = [];

{
  const o = toolCall("simulate_admission", {
    profile: "S",
    sealOk: true,
    depCovered: true,
    planCurrent: true,
    profileCurrent: true,
    policyObsEqualsCommit: true,
    everyTokenFaithful: false,
    jointCompatible: true,
    mechanismsThroughD: true,
    authorizedExact: true,
    durableReceipt: false,
    beliefActivationRequested: false,
  });
  assert(o.admit === false && o.verdict === "REJECT", "admission Faithful fail → REJECT");
  assert(
    (o.failedChecks ?? []).some((c) => /Faithful/i.test(c)),
    "admission failedChecks mentions Faithful",
  );
  cases.push({ id: "admission.reject.faithful", ok: true, proof: o });
}

{
  const o = toolCall("check_dep_covered", {
    tokens: [
      {
        id: "sel1",
        domain: "J_E",
        kind: "selection",
        selfStable: false,
        localA: false,
        coveredByPlanItem: false,
      },
    ],
  });
  assert(o.ok === false && o.uncovered?.includes("sel1"), "DepCovered uncovered sel1");
  cases.push({ id: "dep_covered.uncovered.sel1", ok: true, proof: o });
}

{
  const o = toolCall("recommend_mechanism", {
    authoritativeStateInSameDbTxn: false,
    issuerCanReserveThroughDurability: true,
    serviceCanJoinAtomicCommit: false,
    hardRealtimeBoundsProved: false,
  });
  assert(o.mechanism === "B", "mechanism B for issuer reserve");
  cases.push({ id: "mechanism.B", ok: true, proof: o });
}

{
  const o = toolCall("classify_anomaly", {
    description: "Belief activated before durable receipt arrived",
    domainHints: ["belief"],
  });
  assert(o.kind === "premature_belief_activation", "anomaly premature belief");
  cases.push({ id: "anomaly.premature_belief", ok: true, proof: o });
}

{
  const o = toolCall("compare_profiles", {});
  assert(
    o.focus === "both" && o.strict?.id === "TCT-S" && o.compatible?.id === "TCT-C",
    "profiles both S and C",
  );
  cases.push({ id: "profiles.both", ok: true, proof: { focus: o.focus, strict: o.strict.id, compatible: o.compatible.id } });
}

{
  const o = toolCall("compare_related_work", {
    systems: ["tct", "emilia", "proof_or_stop"],
    lens: "vs_tct",
  });
  const ids = new Set((o.systems ?? []).map((s) => s.id));
  assert(
    o.lens === "vs_tct" &&
      ids.has("tct") &&
      ids.has("emilia") &&
      ids.has("proof_or_stop") &&
      /Cognitive Serializability/.test(o.tctUnique ?? "") &&
      /Compose/i.test(o.compositionRule ?? ""),
    "related_work vs_tct composition",
  );
  cases.push({
    id: "related_work.vs_tct",
    ok: true,
    proof: { lens: o.lens, ids: [...ids], hasUnique: true, hasCompose: true },
  });
}

const completePlusTrue = {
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
};

{
  const o = toolCall("explain_complete_plus", { detail: "summary" });
  assert(
    /COMPLETE\+/.test(o.name ?? "") &&
      Array.isArray(o.conjunctIds) &&
      o.conjunctIds.includes("SealDigestOK+") &&
      o.conjunctIds.includes("ReceiptOK"),
    "explain_complete_plus summary",
  );
  cases.push({
    id: "complete_plus.explain",
    ok: true,
    proof: { name: o.name, conjunctIds: o.conjunctIds },
  });
}

{
  const o = toolCall("simulate_complete_plus", {
    ...completePlusTrue,
    durableReceipt: false,
    receiptBindsSealAndStates: false,
    observedEffectWithoutReceipt: true,
  });
  assert(
    o.completePlus === false &&
      o.verdict === "REJECT" &&
      (o.failedConjuncts ?? []).includes("ReceiptOK"),
    "COMPLETE+ rejects ObservedEffect without receipt",
  );
  cases.push({
    id: "complete_plus.reject.observed_without_receipt",
    ok: true,
    proof: {
      verdict: o.verdict,
      failedConjuncts: o.failedConjuncts,
    },
  });
}

{
  const o = toolCall("simulate_complete_plus", completePlusTrue);
  assert(
    o.completePlus === true && o.verdict === "COMPLETE+",
    "COMPLETE+ passes when StrongSealComplete holds",
  );
  cases.push({
    id: "complete_plus.pass",
    ok: true,
    proof: { verdict: o.verdict, failedConjuncts: o.failedConjuncts },
  });
}

{
  const o = toolCall("simulate_complete_plus", {
    ...completePlusTrue,
    receiptDeadlineConsistent: false,
  });
  assert(
    o.completePlus === false &&
      o.verdict === "REJECT" &&
      (o.failedConjuncts ?? []).includes("TemporalOK+") &&
      (o.failedAtoms ?? []).some((a) => /hold_until < d_time|d_time ≤ hold_until/.test(a)),
    "hold_until < d_time fails TemporalOK+ (reversed d ≤ d_i is not a pass)",
  );
  cases.push({
    id: "complete_plus.reject.holding_before_durability",
    ok: true,
    proof: {
      verdict: o.verdict,
      failedConjuncts: o.failedConjuncts,
      failedAtoms: o.failedAtoms,
    },
  });
}

{
  const o = toolCall("simulate_complete_plus", {
    ...completePlusTrue,
    provenanceOnlyWitness: true,
  });
  assert(
    o.completePlus === false &&
      (o.failedConjuncts ?? []).includes("WitnessedDepOK"),
    "provenance-only witness fails WitnessedDepOK",
  );
  cases.push({
    id: "complete_plus.reject.provenance_only_witness",
    ok: true,
    proof: { verdict: o.verdict, failedConjuncts: o.failedConjuncts },
  });
}

{
  const o = toolCall("simulate_complete_plus", {
    ...completePlusTrue,
    profileAdmissionOk: false,
  });
  assert(
    o.completePlus === false &&
      (o.failedConjuncts ?? []).includes("SemanticOK+"),
    "missing Admit_S/Admit_C fails SemanticOK+",
  );
  cases.push({
    id: "complete_plus.reject.profile_admission",
    ok: true,
    proof: { verdict: o.verdict, failedConjuncts: o.failedConjuncts },
  });
}

{
  const o = toolCall("simulate_complete_plus", {
    ...completePlusTrue,
    sealOk: true,
    effectDigestOk: true,
    mediatorSigVerify: false,
  });
  assert(
    o.completePlus === false &&
      (o.failedConjuncts ?? []).includes("SealDigestOK+"),
    "SealOK∧EffectDigestOK without ζ verify is not COMPLETE+",
  );
  cases.push({
    id: "complete_plus.reject.weak_seal_insufficient",
    ok: true,
    proof: {
      verdict: o.verdict,
      failedConjuncts: o.failedConjuncts,
      failedAtoms: o.failedAtoms,
    },
  });
}

console.log(
  JSON.stringify(
    {
      ok: true,
      proved: cases.length,
      cases: cases.map((c) => ({ id: c.id, ok: c.ok, proof: c.proof })),
    },
    null,
    2,
  ),
);
