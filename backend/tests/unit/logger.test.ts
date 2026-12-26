import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../../src/lib/logger.js';
import { LogMailer, MemoryMailer } from '../../src/modules/auth/mailer.js';

function capture() {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      lines.push(JSON.parse(String(chunk)) as Record<string, unknown>);
      cb();
    },
  });
  return { lines, logger: createLogger({ level: 'info' }, stream) };
}

describe('SEC-LOG-01 log redaction', () => {
  it('redacts credentials, tokens and auth headers at top level and nested', () => {
    const { lines, logger } = capture();
    logger.info(
      {
        password: 'p1',
        token: 't1',
        csrfToken: 'c1',
        body: { password: 'p2', newPassword: 'p3', passwordHash: 'h' },
        req: { headers: { authorization: 'Bearer abc', cookie: 'sid=xyz', 'x-csrf-token': 'c2', accept: 'json' } },
        res: { headers: { 'set-cookie': 'sid=xyz' } },
      },
      'test',
    );
    const text = JSON.stringify(lines[0]);
    for (const secret of ['p1', 't1', 'c1', 'p2', 'p3', '"h"', 'Bearer abc', 'sid=xyz', 'c2']) {
      expect(text).not.toContain(secret);
    }
    expect(text).toContain('[REDACTED]');
    expect(text).toContain('"accept":"json"');
    expect(lines[0]?.service).toBe('event-platform-api');
  });
});

describe('Mailers', () => {
  const msg = { kind: 'PASSWORD_RESET' as const, to: 'a@b.co', subject: 's', text: 't', link: 'http://x/#token=secret' };

  it('LogMailer logs links only when allowed (development)', async () => {
    const dev = capture();
    await new LogMailer(dev.logger, true).send(msg);
    expect(JSON.stringify(dev.lines[0])).toContain('token=secret');
    const prod = capture();
    await new LogMailer(prod.logger, false).send(msg);
    expect(JSON.stringify(prod.lines[0])).not.toContain('secret');
    expect(JSON.stringify(prod.lines[0])).toContain('a@b.co');
  });

  it('MemoryMailer.last filters by kind and recipient', async () => {
    const m = new MemoryMailer();
    await m.send(msg);
    await m.send({ ...msg, to: 'c@d.co' });
    expect(m.last('PASSWORD_RESET')?.to).toBe('c@d.co');
    expect(m.last('PASSWORD_RESET', 'a@b.co')?.to).toBe('a@b.co');
    expect(m.last('EMAIL_VERIFICATION')).toBeUndefined();
  });
});
