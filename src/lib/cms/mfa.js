import "server-only";

import { getRecord, updateRecord } from "@/lib/cms/records";
import { USERS } from "@/lib/cms/users";
import { secretsKey, seal, unseal } from "@/lib/partners/techyaadi-shared";
import {
  newTotpSecret, otpauthUri, groupSecret, verifyTotp, newRecoveryCodes, hashRecovery,
} from "@/lib/cms/totp-shared";

/**
 * Two-step sign-in for staff accounts.
 *
 * Setup is two calls: start (a new secret, kept as "pending" so a half-finished
 * setup never locks anyone out) and confirm (one good code moves it to live and
 * hands back recovery codes, shown once). After that, sign-in asks for a code
 * from the app or one recovery code.
 */

const NO_KEY = "Two-step sign-in needs YAADIGO_SECRETS_KEY set on the server.";

function key() {
  return secretsKey();
}

export async function startMfaSetup(userId) {
  const k = key();
  if (!k) return { error: NO_KEY };
  const user = await getRecord(USERS, userId);
  if (!user) return { error: "No such account." };
  const secret = newTotpSecret();
  await updateRecord(USERS, userId, { mfaPendingEnc: seal(secret, k) });
  return { secret: groupSecret(secret), uri: otpauthUri({ secret, account: user.email }) };
}

export async function confirmMfaSetup(userId, code) {
  const k = key();
  if (!k) return { error: NO_KEY };
  const user = await getRecord(USERS, userId);
  if (!user?.mfaPendingEnc) return { error: "Start the setup again." };
  const secret = unseal(user.mfaPendingEnc, k);
  const step = verifyTotp(secret, code);
  if (step === null) return { error: "That code didn't match. Check the time on your phone and try the newest code." };
  const codes = newRecoveryCodes();
  await updateRecord(USERS, userId, {
    mfaSecretEnc: user.mfaPendingEnc,
    mfaPendingEnc: null,
    mfaEnabledAt: new Date(),
    mfaLastStep: step,
    mfaRecovery: codes.map(hashRecovery),
  });
  return { recoveryCodes: codes };
}

/** A code from the app, or one unused recovery code. Returns { ok } or { error }. */
export async function checkMfa(userId, code) {
  const k = key();
  if (!k) return { error: NO_KEY };
  const user = await getRecord(USERS, userId);
  if (!user?.mfaSecretEnc || !user.mfaEnabledAt) return { error: "Two-step sign-in isn't set up." };

  const typed = String(code ?? "").trim();
  if (/^\d[\d\s]{5,6}$/.test(typed)) {
    const step = verifyTotp(unseal(user.mfaSecretEnc, k), typed, { lastStep: user.mfaLastStep ?? null });
    if (step === null) return { error: "That code didn't match." };
    await updateRecord(USERS, userId, { mfaLastStep: step });
    return { ok: true };
  }

  const digest = hashRecovery(typed);
  const left = user.mfaRecovery ?? [];
  if (!left.includes(digest)) return { error: "That code didn't match." };
  await updateRecord(USERS, userId, { mfaRecovery: left.filter((d) => d !== digest) });
  return { ok: true, usedRecovery: true, recoveryLeft: left.length - 1 };
}

/** Turn it off: by the person (after a good code) or by an admin for a lost phone. */
export async function clearMfa(userId) {
  await updateRecord(USERS, userId, {
    mfaSecretEnc: null,
    mfaPendingEnc: null,
    mfaEnabledAt: null,
    mfaLastStep: null,
    mfaRecovery: [],
  });
  return { ok: true };
}

export async function mfaEnabledFor(userId) {
  const user = await getRecord(USERS, userId);
  return Boolean(user?.mfaEnabledAt && user?.mfaSecretEnc);
}
