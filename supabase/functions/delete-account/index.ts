// supabase/functions/delete-account/index.ts
// Play Store requirement + basic decency for an app holding fit pics.
// Wipes storage folder, then the auth user; FK cascades take the rest.

import { createClient } from 'npm:@supabase/supabase-js@2';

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

    // 1. wipe the photo folder (list caps at 1000; loop until empty)
    for (let i = 0; i < 20; i++) {
      const { data: files } = await admin.storage
        .from('fit-pics')
        .list(user.id, { limit: 1000 });
      if (!files || files.length === 0) break;
      await admin.storage
        .from('fit-pics')
        .remove(files.map((f) => `${user.id}/${f.name}`));
    }

    // 2. delete the auth user — cascades profiles -> ratings, closet_items,
    //    rating_items, saved_fits, looks_log, fits_cache via FKs
    const { error: delErr } = await admin.auth.admin.deleteUser(user.id);
    if (delErr) {
      console.error('EXIT 500: deleteUser', delErr.message);
      return json({ error: `Deletion failed: ${delErr.message}` }, 500);
    }

    return json({ ok: true });
  } catch (e) {
    console.error('EXIT 500', (e as Error).message);
    return json({ error: `Unexpected: ${(e as Error).message}` }, 500);
  }
});