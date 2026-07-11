// lib/api.ts — FULL REPLACEMENT. How the app talks to edge functions.

import { supabase } from './supabase';

export type Suggestion = {
  item: string;
  reason: string;
  budget_hint: string;
  search_query: string;
  shop_url: string;
};

export type ClosetPick = { item_id: string; how: string };

export type Rating = {
  id: string;
  photo_path: string;
  occasion: string | null;
  score: number;
  tier: 'wip' | 'coming_together' | 'serving' | 'iconic';
  fit_score: number;
  color_score: number;
  occasion_score: number;
  working: string;
  fix: string;
  suggestions: Suggestion[];
  closet_picks: ClosetPick[];
  created_at: string;
};

export type RatedItem = { id: string; box_2d: number[] | null };
export type Combo = { label: string; item_ids: string[]; why: string };
export type LookImage = { url: string; thumb: string; source: string };
export type FitsResponse = {
  combos?: Combo[];
  sparse?: { count: number; needed: number; missing: string[] };
};

async function invoke<T>(name: string, body: object): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let msg = error.message ?? 'Something went wrong.';
    try {
      const b = await (error as any).context?.json?.();
      if (b?.error) msg = b.error;
    } catch { /* keep generic */ }
    throw new Error(msg);
  }
  if ((data as any)?.error) throw new Error((data as any).error);
  return data as T;
}

export async function rateOutfit(
  path: string,
  occasion: string | null,
): Promise<{ rating: Rating; items: RatedItem[] }> {
  const res = await invoke<{ rating: Rating; items?: RatedItem[] }>('rate-outfit', {
    path,
    occasion,
  });
  return { rating: res.rating, items: res.items ?? [] };
}

export async function generateFits(force = false): Promise<FitsResponse> {
  return invoke<FitsResponse>('generate-fits', { force });
}

export async function getLooks(query: string): Promise<LookImage[]> {
  const res = await invoke<{ images: LookImage[] }>('get-looks', { query });
  return res.images;
}

export async function deleteAccount(): Promise<void> {
  await invoke<{ ok: boolean }>('delete-account', {});
}

// Flat-lay experiment: called fire-and-forget after a closet confirm.
export async function generateGarmentImage(itemId: string): Promise<void> {
  await invoke<{ ok: boolean }>('garment-image', { item_id: itemId });
}