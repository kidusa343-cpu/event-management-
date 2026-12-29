import { COOKIES } from '@event-platform/shared';
/** Resolves the session cookie (if any) into req.auth. Never rejects — see requireAuth. */
export function authenticate(sessions) {
    return async (req, _res, next) => {
        const token = req.cookies?.[COOKIES.session];
        if (typeof token === 'string' && token.length > 0 && token.length <= 128) {
            const auth = await sessions.resolve(token);
            if (auth)
                req.auth = auth;
        }
        next();
    };
}
//# sourceMappingURL=authenticate.js.map