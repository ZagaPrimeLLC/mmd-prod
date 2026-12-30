import { NextResponse, type NextRequest } from 'next/server';

/** Test copy only, for one look: which project Vercel says is asking. Never the token itself. */
export const dynamic = 'force-dynamic';
export function GET(request: NextRequest) {
  if (process.env.VERCEL_ENV === 'production') return new NextResponse(null, { status: 404 });
  const part = request.headers.get('x-vercel-oidc-token')?.split('.')[1];
  if (!part) return NextResponse.json({ token: false });
  const { iss, aud, sub } = JSON.parse(Buffer.from(part, 'base64url').toString());
  return NextResponse.json({ token: true, iss, aud, sub });
}
