import { Router, type RequestHandler } from 'express';
import { answerInvitationSchema } from '@event-platform/shared';
import { parseInput, sendData } from '../../lib/http.js';
import type { RsvpService } from './rsvp.service.js';

/** Public: the key in the address is the permission. No account, and nothing a guest may not see. */
export function rsvpRouter(rsvp: RsvpService, answerLimiter: RequestHandler): Router {
  const router = Router();
  router.get('/:token', async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    sendData(res, 200, await rsvp.see(String(req.params['token'])));
  });
  router.post('/:token', answerLimiter, async (req, res) => {
    sendData(res, 200, await rsvp.answer(String(req.params['token']), parseInput(answerInvitationSchema, req.body)));
  });
  router.get('/:token/picture', async (req, res) => {
    const file = await rsvp.picture(String(req.params['token']));
    res
      .status(200)
      .set({
        'Content-Type': file.mimeType,
        'Content-Length': String(file.sizeBytes),
        'Content-Disposition': 'inline',
        'Cache-Control': 'private, max-age=300',
        ETag: `"${file.sha256}"`,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; sandbox",
        'Cross-Origin-Resource-Policy': 'same-origin',
      })
      .end(Buffer.from(file.data));
  });
  return router;
}
