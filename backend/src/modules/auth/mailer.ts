import type { Logger } from '../../lib/logger.js';

export type MailKind = 'EMAIL_VERIFICATION' | 'PASSWORD_RESET' | 'REGISTRATION_ATTEMPT';

export interface MailMessage {
  kind: MailKind;
  to: string;
  subject: string;
  text: string;
  /** Present for token-bearing mails; tests read it, production adapters ignore it. */
  link?: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/** Test double that records messages. */
export class MemoryMailer implements Mailer {
  readonly messages: MailMessage[] = [];
  async send(message: MailMessage): Promise<void> {
    this.messages.push(message);
  }
  last(kind: MailKind, to?: string): MailMessage | undefined {
    return this.messages.filter((m) => m.kind === kind && (to === undefined || m.to === to)).at(-1);
  }
}

/**
 * Development mailer: logs metadata. Links (which contain secrets) are logged only
 * outside production so developers can complete verification flows locally.
 */
export class LogMailer implements Mailer {
  constructor(
    private readonly logger: Logger,
    private readonly includeLinks: boolean,
  ) {}
  async send(message: MailMessage): Promise<void> {
    this.logger.info(
      {
        mail: {
          kind: message.kind,
          to: message.to,
          subject: message.subject,
          ...(this.includeLinks && message.link ? { devLink: message.link } : {}),
        },
      },
      'mail sent (log transport)',
    );
  }
}
