import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
/** 256-bit random token, base64url (43 chars). */
export function generateToken() {
    return randomBytes(32).toString('base64url');
}
/** SHA-256 hex digest; used to store tokens so a DB leak does not leak usable tokens. */
export function hashToken(token) {
    return createHash('sha256').update(token, 'utf8').digest('hex');
}
/** Constant-time comparison of a raw token against a stored SHA-256 hex hash. */
export function tokenMatchesHash(token, storedHash) {
    const a = Buffer.from(hashToken(token), 'hex');
    const b = Buffer.from(storedHash, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
}
//# sourceMappingURL=crypto.js.map