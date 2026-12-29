import { ROUTES, apiPath, uuidSchema } from '@event-platform/shared';
import { visitorHeaders } from '@/lib/visitor';

const API = (process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000').replace(/\/$/, '');
const PASSED_ON = ['content-type', 'content-length', 'cache-control', 'etag', 'x-content-type-options', 'content-disposition'];

/**
 * Photos vendors uploaded, at the address listings store them under (/photos/<id>). A route of this app
 * rather than a rewrite, so that the image optimiser can read them like the bundled photography.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) return new Response(null, { status: 404 });
  const known = request.headers.get('if-none-match');
  const upstream = await fetch(`${API}${apiPath(ROUTES.photos.item(id))}`, { cache: 'no-store', headers: { ...visitorHeaders(request.headers.get('x-forwarded-for')), ...(known ? { 'If-None-Match': known } : {}) } });
  const headers = new Headers();
  for (const name of PASSED_ON) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (upstream.status === 304) return new Response(null, { status: 304, headers });
  if (!upstream.ok) return new Response(null, { status: upstream.status === 404 ? 404 : 502 });
  return new Response(upstream.body, { status: 200, headers });
}
