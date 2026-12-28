import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — File uploads and media pipeline.
 * What is left here is not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 *
 * Implemented without object storage, for workspace files (tests/integration/workspace-organize.test.ts, WS-FILE-*) and
 * listing photos (tests/integration/business.test.ts): UPL-02 (BUS-04a), UPL-04 (BUS-04a, BUS-04b), UPL-08 (BUS-04d).
 * UPL-05: the vendor website re-encodes photos in the browser (VW-LIB photo tests); the server does not yet.
 */
describe('File uploads and media pipeline — Uploads', () => {
  it.todo("UPL-01 SEC-UPL presigned upload restricted by content-length-range and content-type");
  it.todo("UPL-03 SEC-UPL EICAR test file is quarantined and never promoted");
  it.todo("UPL-05 images re-encoded, EXIF/GPS stripped, derivatives (320/640/1280/1920) generated");
  it.todo("UPL-06 private media served only via short-lived signed URLs after an authorization check");
  it.todo("UPL-07 another tenant cannot obtain a signed URL for media they do not own (404)");
});
