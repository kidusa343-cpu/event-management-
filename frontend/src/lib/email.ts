/**
 * Whether the platform sends email (EMAIL_DELIVERY, the same value as the API's; backend/src/config/env.ts). While it
 * is off, no page may promise a mail or wait for one. Server only: read when a page is made.
 */
export const emailIsOff = () => process.env.EMAIL_DELIVERY !== 'log';

/** How people reach the operator, as shown to them: an email address, a phone number or a few words. */
export const supportContact = () => process.env.SUPPORT_CONTACT?.trim() || null;
