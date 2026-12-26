import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — File uploads and media pipeline.
 * Feature not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 */
describe('File uploads and media pipeline — Uploads', () => {
  it.todo("UPL-01 SEC-UPL presigned upload restricted by content-length-range and content-type");
  it.todo("UPL-02 SEC-UPL magic-byte sniffing must match declared MIME and allow-list");
  it.todo("UPL-03 SEC-UPL EICAR test file is quarantined and never promoted");
  it.todo("UPL-04 SEC-UPL object keys are server-generated UUIDs; user filenames are metadata only (no path traversal)");
  it.todo("UPL-05 images re-encoded, EXIF/GPS stripped, derivatives (320/640/1280/1920) generated");
  it.todo("UPL-06 private media served only via short-lived signed URLs after an authorization check");
  it.todo("UPL-07 another tenant cannot obtain a signed URL for media they do not own (404)");
  it.todo("UPL-08 per-organization storage quota enforced");
});
