/** Operator stub of `../keys`: the .rdpack key and the signing key are not in the operator app. */
import { studioOnly } from "./studioOnly";

type Real = typeof import("../keys");

export const PACK_KEY_ID = "" as Real["PACK_KEY_ID"];
export const SIGNING_KEY_ID = "" as Real["SIGNING_KEY_ID"];
export const ed25519PublicKeyRaw = studioOnly<Real["ed25519PublicKeyRaw"]>("ed25519PublicKeyRaw");
export const ed25519PrivateKeyFromSeed = studioOnly<Real["ed25519PrivateKeyFromSeed"]>("ed25519PrivateKeyFromSeed");
export const generateSigningKeyPair = studioOnly<Real["generateSigningKeyPair"]>("generateSigningKeyPair");
export const getPackKey = studioOnly<Real["getPackKey"]>("getPackKey");
export const getAesKey = studioOnly<Real["getAesKey"]>("getAesKey");
export const getSigningPrivateKey = studioOnly<Real["getSigningPrivateKey"]>("getSigningPrivateKey");
export const getSigningPublicKey: Real["getSigningPublicKey"] = () => null;
export const ensureStudioKeys = studioOnly<Real["ensureStudioKeys"]>("ensureStudioKeys");
export const isTestKey: Real["isTestKey"] = () => false;
export const listKeys: Real["listKeys"] = () => [];
export const embeddedKeySummary = studioOnly<Real["embeddedKeySummary"]>("embeddedKeySummary");
export const _internal = {} as Real["_internal"];
