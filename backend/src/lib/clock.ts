/** Injectable clock so time-dependent logic (expiry, lockout) is testable without sleeping. */
export type Clock = () => Date;
export const systemClock: Clock = () => new Date();
