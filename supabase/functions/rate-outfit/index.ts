// supabase/functions/rate-outfit/index.ts
// The core loop. One Gemini call returns rating + extracted garments.
// Keys live in Supabase secrets. The app never sees them.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { encodeBase64 } from 'jsr:@std/encoding/base64';

const MODEL = 'gemini-2.5-flash';
const FALLBACK_MODEL = 'gemini-3.0-flash'; // tried if the primary is overloaded
const DAILY_LIMIT = 25; // dev setting — drop to the real free-tier cap before launch

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Retries transient overload (503/429) with backoff, then falls back to the
// second model. 404 on a model id skips straight to the next model.
async function callGeminiWithRetry(requestBody: unknown): Promise<Response> {
  let last: Response | null = null;
  for (const model of [MODEL, FALLBACK_MODEL]) {
    const attempts = model === MODEL ? 3 : 2;
    for (let i = 0; i < attempts; i++) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${Deno.env.get('GEMINI_API_KEY')}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        },
      );
      if (res.ok) return res;
      last = res;
      if (res.status === 503 || res.status === 429) {
        console.error(`retry: ${model} attempt ${i + 1} got ${res.status}`);
        await res.body?.cancel();
        await sleep(1500 * (i + 1));
        continue;
      }
      if (res.status === 404) {
        console.error(`model ${model} not found, trying next`);
        await res.body?.cancel();
        break; // next model
      }
      return res; // non-retryable error: surface it
    }
  }
  return last!;
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    is_outfit: { type: 'BOOLEAN' },
    score: { type: 'NUMBER' },
    fit_score: { type: 'NUMBER' },
    color_score: { type: 'NUMBER' },
    occasion_score: { type: 'NUMBER' },
    working: { type: 'STRING' },
    fix: { type: 'STRING' },
    from_your_closet: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          item_id: { type: 'STRING' },
          how: { type: 'STRING' },
        },
        required: ['item_id', 'how'],
      },
    },
    suggestions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          item: { type: 'STRING' },
          reason: { type: 'STRING' },
          budget_hint: { type: 'STRING' },
          search_query: { type: 'STRING' },
        },
        required: ['item', 'reason', 'search_query'],
      },
    },
    garments: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          category: { type: 'STRING' },
          label: { type: 'STRING' },
          color: { type: 'STRING' },
          pattern: { type: 'STRING' },
          vibe_tags: { type: 'ARRAY', items: { type: 'STRING' } },
          box_2d: { type: 'ARRAY', items: { type: 'NUMBER' } },
        },
        required: ['category', 'label'],
      },
    },
  },
  required: ['is_outfit', 'score', 'working', 'fix', 'from_your_closet', 'suggestions', 'garments'],
};

function buildPrompt(profile: any, occasion: string | null, closetCatalog: string): string {
  const dept =
    profile?.department === 'womens' ? 'womenswear' :
    profile?.department === 'mens' ? 'menswear' : 'any section';
  const vibes = (profile?.vibes ?? []).join(', ') || 'not specified';
  const budget =
    profile?.budget_min != null || profile?.budget_max != null
      ? `\u20B9${profile.budget_min ?? 0}\u2013${profile.budget_max ?? 'no max'} per item`
      : 'not specified';

  return `You are a sharp, honest, kind fashion stylist for the app Iconic.
Analyze the outfit in the photo.

USER CONTEXT
- Shops: ${dept}
- Style vibes they like: ${vibes}
- Occasion for THIS fit: ${occasion ?? 'not given — infer the most likely occasion from the outfit'}
- Shopping budget: ${budget}

THEIR CLOSET (items they already OWN; one per line: id | category | label | color)
${closetCatalog || '(empty — new user, skip closet recommendations)'}

HARD RULES
- Rate ONLY the clothing and styling. NEVER comment on the person's body, weight, skin, face, or attractiveness. No exceptions.
- Be honest but constructive. Kind, specific, never cruel. No generic filler advice.
- Judge against THEIR vibes and occasion, not a universal standard.
- NOTICE EVERYTHING: accessories (jewelry, watch, bag, belt, hat, glasses, scarf, hair accessories) and micro-details (cuffing, sleeve rolls, tuck/untuck, sock color, lace choice, layering order, how the fit is styled). Small details should influence scores and at least one of working/fix when they matter. A great accessory can lift a fit; a clashing one can drag it.
- If no discernible outfit is visible (no person wearing clothes, or too dark/blurry), set is_outfit=false and leave other fields minimal.

SCORING (0-10, decimals fine)
- score: overall. 9+ is rare and means genuinely exceptional.
- fit_score: silhouette, proportions, how pieces sit.
- color_score: palette cohesion.
- occasion_score: how right it is for the stated occasion.

OUTPUT
- working: 1-2 sentences on the strongest thing about this fit.
- from_your_closet: FIRST check their closet. 0-3 owned items (NOT already being worn in this photo) that would fix the issues or elevate this fit. Copy item_id EXACTLY from the closet lines above; never invent ids. For each, "how" is one concrete sentence on using it in this fit. Empty array if nothing genuinely helps.
- fix: 1-2 sentences on the single highest-impact improvement.
- suggestions: 1-3 purchasable items that would elevate this fit, respecting their budget. These may complement closet picks as genuine upgrades (e.g. their owned white sneakers work, but cream ones would settle the palette even more) — be honest, never push a purchase where an owned item fully solves it. Each search_query must be concrete shopping search terms (include ${dept === 'any section' ? 'neutral terms' : dept} wording where relevant), e.g. "cream low top sneakers women".
- garments: every clearly visible item they are WEARING (not suggestions) — including accessories, however small: earrings, rings, watches, bags, belts, hats, scarves. category must be one of: top, bottom, shoes, layer, accessory. label is short and specific, e.g. "oversized denim jacket", "thin gold hoop earrings". For each garment also give box_2d: a tight bounding box around it as [ymin, xmin, ymax, xmax], each value normalized to 0-1000 relative to the image.`;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  try {
    // ---- who is calling ----
    const authHeader = req.headers.get('Authorization') ?? '';
    const asUser = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: userErr } = await asUser.auth.getUser();
    if (userErr || !user) {
      console.error('EXIT 401: no user', userErr?.message);
      return json({ error: 'Not signed in.' }, 401);
    }

    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    // ---- input ----
    const { path, occasion } = await req.json().catch(() => ({}));
    if (!path || typeof path !== 'string' || !path.startsWith(user.id + '/')) {
      console.error('EXIT 400: bad path', path);
      return json({ error: 'Bad photo path.' }, 400);
    }

    // ---- quota (server-side, always) ----
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const { count } = await admin
      .from('ratings')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('created_at', dayStart.toISOString());
    if ((count ?? 0) >= DAILY_LIMIT) {
      console.error('EXIT 429: quota', count);
      return json({ error: 'Daily rating limit reached — come back tomorrow.' }, 429);
    }

    // ---- context + photo ----
    const { data: profile } = await admin
      .from('profiles').select('*').eq('id', user.id).single();

    const { data: blob, error: dlErr } = await admin.storage
      .from('fit-pics').download(path);
    if (dlErr || !blob) {
      console.error('EXIT 404: photo download', dlErr?.message);
      return json({ error: 'Photo not found in storage.' }, 404);
    }
    const photoB64 = encodeBase64(new Uint8Array(await blob.arrayBuffer()));

    // confirmed closet: feeds the prompt catalog AND the dup check later
    const { data: confirmed } = await admin
      .from('closet_items')
      .select('id,label,category,color')
      .eq('user_id', user.id)
      .eq('status', 'confirmed');
    const closetCatalog = (confirmed ?? [])
      .map((c) => `${c.id} | ${c.category} | ${c.label} | ${c.color ?? '?'}`)
      .join('\n');

    // ---- Gemini ----
    const geminiRes = await callGeminiWithRetry({
      contents: [{
        parts: [
          { inline_data: { mime_type: 'image/jpeg', data: photoB64 } },
          { text: buildPrompt(profile, occasion ?? null, closetCatalog) },
        ],
      }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: SCHEMA,
        temperature: 0.4,
      },
    });
    if (!geminiRes.ok) {
      const t = await geminiRes.text();
      console.error('EXIT 502: gemini', geminiRes.status, t.slice(0, 500));
      if (geminiRes.status === 503 || geminiRes.status === 429) {
        return json({ error: 'The stylist is swamped right now — try again in a minute.' }, 503);
      }
      return json({ error: `AI call failed (${geminiRes.status}): ${t.slice(0, 300)}` }, 502);
    }
    const g = await geminiRes.json();
    const raw = g.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) {
      console.error('EXIT 502: empty response', JSON.stringify(g).slice(0, 500));
      return json({ error: 'Empty AI response.' }, 502);
    }
    const ai = JSON.parse(raw);

    if (!ai.is_outfit) {
      console.error('EXIT 422: not an outfit');
      return json({ error: 'No outfit detected — try a clearer, full-fit photo.' }, 422);
    }

    // ---- tier is computed HERE, never trusted from the model ----
    const clamp = (n: unknown) =>
      Math.round(Math.max(0, Math.min(10, Number(n) || 0)) * 10) / 10;
    const score = clamp(ai.score);
    const tier =
      score >= 9 ? 'iconic' :
      score >= 7 ? 'serving' :
      score >= 4 ? 'coming_together' : 'wip';

    const tag = Deno.env.get('AFFILIATE_TAG') ?? '';
    const suggestions = (Array.isArray(ai.suggestions) ? ai.suggestions : [])
      .slice(0, 3)
      .map((s: any) => {
        const q = String(s.search_query ?? s.item ?? '').trim();
        return {
          item: String(s.item ?? ''),
          reason: String(s.reason ?? ''),
          budget_hint: String(s.budget_hint ?? ''),
          search_query: q,
          shop_url: `https://www.amazon.in/s?k=${encodeURIComponent(q)}${tag ? `&tag=${encodeURIComponent(tag)}` : ''}`,
        };
      });

    const ownedIds = new Set((confirmed ?? []).map((c) => c.id));
    const closetPicks = (Array.isArray(ai.from_your_closet) ? ai.from_your_closet : [])
      .map((p: any) => ({ item_id: String(p.item_id ?? ''), how: String(p.how ?? '') }))
      .filter((p: any) => ownedIds.has(p.item_id))
      .slice(0, 3);

    const { data: rating, error: insErr } = await admin
      .from('ratings')
      .insert({
        user_id: user.id,
        photo_path: path,
        occasion: occasion ?? null,
        score,
        tier,
        fit_score: clamp(ai.fit_score),
        color_score: clamp(ai.color_score),
        occasion_score: clamp(ai.occasion_score),
        working: String(ai.working ?? ''),
        fix: String(ai.fix ?? ''),
        suggestions,
        closet_picks: closetPicks,
        model_version: MODEL,
      })
      .select()
      .single();
    if (insErr || !rating) {
      console.error('EXIT 500: db insert', insErr?.message);
      return json({ error: `DB write failed: ${insErr?.message}` }, 500);
    }

    // ---- garments -> unconfirmed closet items (+ crude dup candidates) ----
    const validCats = ['top', 'bottom', 'shoes', 'layer', 'accessory'];
    const garments = (Array.isArray(ai.garments) ? ai.garments : []).slice(0, 8);
    const firstWord = (s: string) => s.toLowerCase().split(/[\s-]+/)[0] ?? '';
    const rows = garments.map((gm: any) => {
      const category = validCats.includes(gm.category) ? gm.category : 'accessory';
      const color = String(gm.color ?? '');
      const dup = (confirmed ?? []).find(
        (c) => c.category === category && color && firstWord(String(c.color ?? '')) === firstWord(color),
      );
      return {
        user_id: user.id,
        category,
        label: String(gm.label ?? 'item'),
        color: color || null,
        pattern: gm.pattern ? String(gm.pattern) : null,
        vibe_tags: Array.isArray(gm.vibe_tags) ? gm.vibe_tags.map(String) : [],
        dup_candidate: dup?.id ?? null,
        first_seen_rating: rating.id,
      };
    });

    let returnedItems: { id: string; box_2d: number[] | null }[] = [];
    if (rows.length) {
      // one bulk insert; RETURNING preserves insert order, so ids align with garments
      const { data: inserted } = await admin
        .from('closet_items')
        .insert(rows)
        .select('id');
      returnedItems = (inserted ?? []).map((item, i) => ({
        id: item.id,
        box_2d:
          Array.isArray(garments[i]?.box_2d) && garments[i].box_2d.length === 4
            ? garments[i].box_2d.map(Number)
            : null,
      }));
      if (returnedItems.length) {
        await admin
          .from('rating_items')
          .insert(returnedItems.map((r) => ({ rating_id: rating.id, item_id: r.id })));
      }
    }

    return json({ rating, items: returnedItems });
  } catch (e) {
    console.error('EXIT 500: unexpected', (e as Error).message, (e as Error).stack?.slice(0, 500));
    return json({ error: `Unexpected: ${(e as Error).message}` }, 500);
  }
});