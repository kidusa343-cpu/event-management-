import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — Notifications and messaging.
 * Feature not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 */
describe('Notifications and messaging — Notifications', () => {
  it.todo("NTF-01 booking/request/quotation events produce in-app notifications via the outbox");
  it.todo("NTF-02 users only read and mark their own notifications");
  it.todo("NTF-03 email notifications respect user preferences");
  it.todo("NTF-04 notification delivery retries with backoff; dead-lettered after max attempts");
  it.todo("NTF-05 duplicate outbox events do not produce duplicate notifications");
  it.todo("NTF-06 unread count endpoint is O(1) via indexed query");
});

describe('Notifications and messaging — Messaging', () => {
  it.todo("MSG-01 conversations exist only between a customer and an organization in the context of a request/booking/quotation");
  it.todo("MSG-02 only participants can read or post (others 404)");
  it.todo("MSG-03 message length capped; content stored as plain text and rendered escaped");
  it.todo("MSG-04 attachments go through the upload pipeline");
  it.todo("MSG-05 message posting is rate limited per user");
  it.todo("MSG-06 cursor pagination ordered by created_at, id");
});
