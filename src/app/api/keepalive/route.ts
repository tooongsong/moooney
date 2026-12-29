import { sql } from 'drizzle-orm';
import { db } from '@/db';

// Hit daily by the Vercel cron in vercel.json so the free Supabase project never looks idle.
// A direct Postgres query alone did not stop the pause (it happened anyway in December 2026),
// so this also makes one request through Supabase's own API gateway (the Auth health check), which is
// what its activity check sees. ponytail: public and unauthenticated — it only reads a health status.
export const dynamic = 'force-dynamic';

export async function GET() {
  await db.execute(sql`select 1`);
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health`, {
    headers: { apikey: key },
    cache: 'no-store',
  });
  return Response.json({ ok: res.ok, api: res.status }, { status: res.ok ? 200 : 502 });
}
