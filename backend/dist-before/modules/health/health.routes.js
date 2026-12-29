import { Router } from 'express';
import { ROUTES } from '@event-platform/shared';
function withTimeout(promise, ms) {
    let timer;
    const timeout = new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
/** Sends a small JSON body without Express's per-response ETag hashing (probes are never cached). */
function sendProbe(res, status, payload) {
    const body = JSON.stringify(payload);
    res.status(status);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Length', Buffer.byteLength(body));
    res.end(body);
}
export function healthRouter(deps) {
    const router = Router();
    const timeoutMs = deps.readinessTimeoutMs ?? 2_000;
    /**
     * Single-flight readiness: probes that arrive while a database ping is already in flight share its
     * result instead of queueing another round-trip. Every answer still reflects a ping that started
     * after (or concurrently with) the request — nothing is cached once the ping settles.
     */
    let inFlight;
    const checkDatabase = () => {
        inFlight ??= withTimeout(deps.pingDatabase(), timeoutMs)
            .then(() => true, (err) => {
            deps.logger.warn({ err }, 'readiness check failed');
            return false;
        })
            .finally(() => {
            inFlight = undefined;
        });
        return inFlight;
    };
    router.get(ROUTES.health.live.replace('/health', ''), (_req, res) => {
        const body = { status: 'ok', uptimeSeconds: Math.round(process.uptime()) };
        sendProbe(res, 200, { data: body });
    });
    router.get(ROUTES.health.ready.replace('/health', ''), async (_req, res) => {
        const ok = await checkDatabase();
        const body = ok
            ? { status: 'ok', checks: { database: 'ok' } }
            : { status: 'unavailable', checks: { database: 'fail' } };
        sendProbe(res, ok ? 200 : 503, { data: body });
    });
    return router;
}
//# sourceMappingURL=health.routes.js.map