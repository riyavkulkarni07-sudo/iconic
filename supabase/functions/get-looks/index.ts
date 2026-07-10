// supabase/functions/get-looks/index.ts
// "Show looks": Serper image search behind the shared cache.
// Only fires on tap; only real fetches count against the daily cap.

import { createClient } from 'npm:@supabase/supabase-js@2';

const LOOKS_DAILY_LIMIT = 30; // dev setting — drop before launch
const CACHE_DAYS = 30;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const asUser = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: userErr } = await asUser.auth.getUser();
    if (userErr || !user) {
      console.error('EXIT 401', userErr?.message);
      return json({ error: 'Not signed in.' }, 401);
    }

    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const { query } = await req.json().catch(() => ({}));
    const q = String(query ?? '').trim().toLowerCase();
    if (!q) return json({ error: 'No search query.' }, 400);

    const hash = await sha256(q);

    // cache first — hits are free and don't touch the quota
    const { data: cached } = await admin
      .from('image_cache').select('*').eq('query_hash', hash).maybeSingle();
    if (cached) {
      const ageDays = (Date.now() - new Date(cached.fetched_at).getTime()) / 86400000;
      if (ageDays < CACHE_DAYS) return json({ images: cached.results });
    }

    // quota (real fetches only)
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const { count } = await admin
      .from('looks_log')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('created_at', dayStart.toISOString());
    if ((count ?? 0) >= LOOKS_DAILY_LIMIT) {
      console.error('EXIT 429: looks quota', count);
      return json({ error: 'Daily inspo limit reached — back tomorrow.' }, 429);
    }

    // Serper images
    const serperRes = await fetch('https://google.serper.dev/images', {
      method: 'POST',
      headers: {
        'X-API-KEY': Deno.env.get('SERPER_API_KEY') ?? '',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ q: `${q} outfit`, num: 8, gl: 'in' }),
    });
    if (!serperRes.ok) {
      const t = await serperRes.text();
      console.error('EXIT 502: serper', serperRes.status, t.slice(0, 300));
      return json({ error: `Image search failed (${serperRes.status}).` }, 502);
    }
    const s = await serperRes.json();
    const images = (Array.isArray(s.images) ? s.images : [])
      .slice(0, 3)
      .map((img: any) => ({
        url: String(img.imageUrl ?? ''),
        thumb: String(img.thumbnailUrl ?? img.imageUrl ?? ''),
        source: String(img.link ?? ''),
      }))
      .filter((img: any) => img.url);

    if (!images.length) {
      console.error('EXIT 404: no images for', q);
      return json({ error: 'No inspo found for this one.' }, 404);
    }

    await admin.from('image_cache').upsert({
      query_hash: hash,
      query: q,
      results: images,
      fetched_at: new Date().toISOString(),
    });
    await admin.from('looks_log').insert({ user_id: user.id, query: q });

    return json({ images });
  } catch (e) {
    console.error('EXIT 500', (e as Error).message);
    return json({ error: `Unexpected: ${(e as Error).message}` }, 500);
  }
});