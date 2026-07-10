// supabase/functions/garment-image/index.ts
// Flat-lay experiment: re-render ONE confirmed garment as a clean product
// shot, from the fit pic it was first seen in. Fires only on closet confirm.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { decodeBase64, encodeBase64 } from 'jsr:@std/encoding/base64';

const MODEL = 'gemini-3.1-flash-lite-image'; // Nano Banana 2 Lite
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Configurable seatbelt: `npx supabase secrets set FLATS_DAILY_LIMIT=200`
// changes it live, no redeploy. Default 100/day (~Rs.300 worst case).
const FLATS_DAILY_LIMIT = Number(Deno.env.get('FLATS_DAILY_LIMIT') ?? '100');

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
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

    const { item_id } = await req.json().catch(() => ({}));
    if (!item_id) return json({ error: 'No item.' }, 400);

    const { data: item } = await admin
      .from('closet_items')
      .select('id,label,color,pattern,thumb_path,first_seen_rating,user_id,status')
      .eq('id', item_id)
      .eq('user_id', user.id)
      .single();
    if (!item) {
      console.error('EXIT 404: item', item_id);
      return json({ error: 'Item not found.' }, 404);
    }
    // already flat-laid: idempotent no-op
    const flatPath = `${user.id}/flats/${item.id}.jpg`;
    if (item.thumb_path === flatPath) return json({ ok: true, skipped: true });

    // daily cap (reuses looks_log with a prefix — pragmatic, not pretty)
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const { count } = await admin
      .from('looks_log')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .like('query', 'flatlay:%')
      .gte('created_at', dayStart.toISOString());
    if ((count ?? 0) >= FLATS_DAILY_LIMIT) {
      console.error('EXIT 429: flats quota', count);
      return json({ error: 'Daily flat-lay limit reached.' }, 429);
    }

    // source image: prefer the item's own crop (a close-up the model can
    // read), fall back to the full fit pic it was first seen in.
    let sourcePath: string | null =
      item.thumb_path && !item.thumb_path.includes('/flats/')
        ? item.thumb_path
        : null;
    if (!sourcePath) {
      const { data: rating } = await admin
        .from('ratings')
        .select('photo_path')
        .eq('id', item.first_seen_rating)
        .single();
      sourcePath = rating?.photo_path ?? null;
    }
    if (!sourcePath) {
      console.error('EXIT 404: no source image');
      return json({ error: 'Source photo not found.' }, 404);
    }
    const { data: blob, error: dlErr } = await admin.storage
      .from('fit-pics')
      .download(sourcePath);
    if (dlErr || !blob) {
      console.error('EXIT 404: photo download', dlErr?.message);
      return json({ error: 'Photo not found.' }, 404);
    }
    const photoB64 = encodeBase64(new Uint8Array(await blob.arrayBuffer()));

    const desc = [item.color, item.pattern, item.label].filter(Boolean).join(' ');
    const prompt =
      `The photo shows a garment being worn (it may be a full outfit or a close-up crop). Produce a clean e-commerce ` +
      `product photo of ONLY the ${desc}: the garment presented flat-lay or on an ` +
      `invisible mannequin, centered on a plain light-grey studio background. ` +
      `Reproduce its exact color, pattern, fabric texture, and details faithfully. ` +
      `Do not include the person, any body parts, or any other clothing items. ` +
      `Do not add text, logos, or props.`;

    let genRes: Response | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      genRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${Deno.env.get('GEMINI_API_KEY')}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [
                { inline_data: { mime_type: 'image/jpeg', data: photoB64 } },
                { text: prompt },
              ],
            }],
            generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
          }),
        },
      );
      if (genRes.ok) break;
      if (genRes.status === 503 || genRes.status === 429 || genRes.status === 500) {
        console.error(`retry: attempt ${attempt + 1} got ${genRes.status}`);
        await genRes.body?.cancel();
        await sleep(2000 * (attempt + 1));
        continue;
      }
      break; // non-retryable
    }
    if (!genRes || !genRes.ok) {
      const t = genRes ? await genRes.text() : 'no response';
      const st = genRes?.status ?? 0;
      console.error('EXIT 502: gen', st, t.slice(0, 400));
      return json({ error: `Image generation failed (${st}).` }, 502);
    }
    const g = await genRes!.json();
    const parts = g.candidates?.[0]?.content?.parts ?? [];
    const imgPart = parts.find(
      (p: any) => p.inlineData?.data || p.inline_data?.data,
    );
    const imgB64 = imgPart?.inlineData?.data ?? imgPart?.inline_data?.data;
    if (!imgB64) {
      console.error('EXIT 502: no image part', JSON.stringify(g).slice(0, 400));
      return json({ error: 'Model returned no image.' }, 502);
    }

    const { error: upErr } = await admin.storage
      .from('fit-pics')
      .upload(flatPath, decodeBase64(imgB64), {
        contentType: 'image/jpeg',
        upsert: true,
      });
    if (upErr) {
      console.error('EXIT 500: upload', upErr.message);
      return json({ error: `Upload failed: ${upErr.message}` }, 500);
    }

    await admin.from('closet_items').update({ thumb_path: flatPath }).eq('id', item.id);
    await admin.from('looks_log').insert({ user_id: user.id, query: `flatlay:${item.id}` });

    return json({ ok: true });
  } catch (e) {
    console.error('EXIT 500', (e as Error).message);
    return json({ error: `Unexpected: ${(e as Error).message}` }, 500);
  }
});