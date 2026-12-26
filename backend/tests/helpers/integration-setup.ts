import { afterAll, beforeEach } from 'vitest';
import { resetDatabase } from './db.js';
import { disconnectTestPrisma, getTestPrisma } from './test-app.js';

beforeEach(async () => {
  await resetDatabase(getTestPrisma());
});

afterAll(async () => {
  await disconnectTestPrisma();
});
