// supabase/functions/generate-fits/index.ts
// Text-only Gemini call: confirmed closet catalog in, 3-5 combos out.
// Cached against a closet hash so repeat opens cost nothing.

import { createClient } from 'npm:@supabase/supabase-js@2';

const MODEL = 'gemini-2.5-flash';
const MIN_ITEMS = 4;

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

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    combos: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          label: { type: 'STRING' },
          item_ids: { type: 'ARRAY', items: { type: 'STRING' } },
          why: { type: 'STRING' },
        },
        required: ['label', 'item_ids', 'why'],
      },
    },
  },
  required: ['combos'],
};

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

    const { force } = await req.json().catch(() => ({ force: false }));

    const { data: items } = await admin
      .from('closet_items')
      .select('id,label,category,color,vibe_tags')
      .eq('user_id', user.id)
      .eq('status', 'confirmed');

    const list = items ?? [];
    if (list.length < MIN_ITEMS) {
      const cats = new Set(list.map((i) => i.category));
      const missing = ['top', 'bottom', 'shoes'].filter((c) => !cats.has(c));
      return json({ sparse: { count: list.length, needed: MIN_ITEMS, missing } });
    }

    const hash = await sha256(list.map((i) => i.id).sort().join(','));
    if (!force) {
      const { data: cache } = await admin
        .from('fits_cache').select('*').eq('user_id', user.id).maybeSingle();
      if (cache && cache.closet_hash === hash) {
        return json({ combos: cache.combos });
      }
    }

    const { data: profile } = await admin
      .from('profiles').select('vibes,occasions,department').eq('id', user.id).single();

    const catalog = list
      .map((i) => `${i.id} | ${i.category} | ${i.label} | ${i.color ?? '?'} | ${(i.vibe_tags ?? []).join('/')}`)
      .join('\n');

    const prompt = `You are a stylist for the app Iconic. Build outfits ONLY from this closet.

CLOSET (one item per line: id | category | label | color | vibes)
${catalog}

USER: vibes ${(profile?.vibes ?? []).join(', ') || 'unspecified'}; dresses for ${(profile?.occasions ?? []).join(', ') || 'everyday'}.

TASK: propose 3-5 wearable combos. Each combo:
- label: a short evocative name (2-3 words, e.g. "Campus casual").
- item_ids: 2-5 ids copied EXACTLY from the closet lines. A sensible outfit (a top and a bottom, plus optional shoes/layer/accessory). Never invent ids.
- why: ONE sentence on what unites the combo (color story, vibe, occasion).
Vary the combos; don't reuse the same anchor piece in all of them.`;

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${Deno.env.get('GEMINI_API_KEY')}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: SCHEMA,
            temperature: 0.7,
          },
        }),
      },
    );
    if (!geminiRes.ok) {
      const t = await geminiRes.text();
      console.error('EXIT 502: gemini', geminiRes.status, t.slice(0, 500));
      return json({ error: `AI call failed (${geminiRes.status}).` }, 502);
    }
    const g = await geminiRes.json();
    const raw = g.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) {
      console.error('EXIT 502: empty', JSON.stringify(g).slice(0, 400));
      return json({ error: 'Empty AI response.' }, 502);
    }
    const ai = JSON.parse(raw);

    // keep only combos whose ids all exist in the closet
    const validIds = new Set(list.map((i) => i.id));
    const combos = (Array.isArray(ai.combos) ? ai.combos : [])
      .map((c: any) => ({
        label: String(c.label ?? 'Combo'),
        item_ids: (Array.isArray(c.item_ids) ? c.item_ids.map(String) : [])
          .filter((id: string) => validIds.has(id)),
        why: String(c.why ?? ''),
      }))
      .filter((c: any) => c.item_ids.length >= 2)
      .slice(0, 5);

    if (!combos.length) {
      console.error('EXIT 502: no valid combos after filtering');
      return json({ error: 'Couldn\u2019t build combos — try refreshing.' }, 502);
    }

    await admin.from('fits_cache').upsert({
      user_id: user.id,
      closet_hash: hash,
      combos,
      created_at: new Date().toISOString(),
    });

    return json({ combos });
  } catch (e) {
    console.error('EXIT 500', (e as Error).message);
    return json({ error: `Unexpected: ${(e as Error).message}` }, 500);
  }
});