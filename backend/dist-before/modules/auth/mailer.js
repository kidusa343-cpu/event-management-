/** Test double that records messages. */
export class MemoryMailer {
    messages = [];
    async send(message) {
        this.messages.push(message);
    }
    last(kind, to) {
        return this.messages.filter((m) => m.kind === kind && (to === undefined || m.to === to)).at(-1);
    }
}
/**
 * Development mailer: logs metadata. Links (which contain secrets) are logged only
 * outside production so developers can complete verification flows locally.
 */
export class LogMailer {
    logger;
    includeLinks;
    constructor(logger, includeLinks) {
        this.logger = logger;
        this.includeLinks = includeLinks;
    }
    async send(message) {
        this.logger.info({
            mail: {
                kind: message.kind,
                to: message.to,
                subject: message.subject,
                ...(this.includeLinks && message.link ? { devLink: message.link } : {}),
            },
        }, 'mail sent (log transport)');
    }
}
//# sourceMappingURL=mailer.js.map