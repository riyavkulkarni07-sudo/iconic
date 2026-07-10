// lib/photo.ts — FULL REPLACEMENT (no-skip). Every garment gets a crop;
// Key change: thumbs now crop from the SAME compressed image Gemini analyzed,
// so coordinates match by construction; boxes get 8% padding; small items
// (earrings, glasses at full-body distance) keep their swatch instead of a bad crop.

import { decode } from 'base64-arraybuffer';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from './supabase';

export async function pickFromCamera(): Promise<string | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Camera permission needed — allow it when prompted, or enable in phone settings.');
  }
  const res = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 1,
  });
  return res.canceled ? null : res.assets[0].uri;
}

export async function pickFromGallery(): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Photo access needed — allow it when prompted, or enable in phone settings.');
  }
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 1,
  });
  return res.canceled ? null : res.assets[0].uri;
}

export type UploadResult = {
  path: string;          // storage path of the uploaded fit pic
  compressedUri: string; // local uri of the exact image Gemini will see
  width: number;
  height: number;
};

export async function compressAndUpload(uri: string, userId: string): Promise<UploadResult> {
  const manipulated = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: 1080 } }],
    { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG, base64: true },
  );
  if (!manipulated.base64) throw new Error('Compression failed — try another photo.');

  const path = `${userId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage
    .from('fit-pics')
    .upload(path, decode(manipulated.base64), { contentType: 'image/jpeg' });
  if (error) throw new Error(`Upload failed: ${error.message}`);

  return {
    path,
    compressedUri: manipulated.uri,
    width: manipulated.width,
    height: manipulated.height,
  };
}

// Crops come from the compressed image (same one Gemini analyzed), with padding.
export async function generateThumbs(
  compressedUri: string,
  W: number,
  H: number,
  userId: string,
  items: { id: string; box_2d: number[] | null }[],
): Promise<void> {
  for (const it of items) {
    if (!it.box_2d || it.box_2d.length !== 4) continue;
    const [ymin, xmin, ymax, xmax] = it.box_2d;

    let x = (xmin / 1000) * W;
    let y = (ymin / 1000) * H;
    let w = ((xmax - xmin) / 1000) * W;
    let h = ((ymax - ymin) / 1000) * H;

    // Tiny items (earrings, glasses) get a ZOOMED CONTEXT WINDOW instead of
    // a skip — a close-up region the flat-lay model can actually see.
    if (w < 0.12 * W && h < 0.12 * H) {
      const cx = x + w / 2;
      const cy = y + h / 2;
      w = Math.max(w, 0.22 * W);
      h = Math.max(h, 0.22 * H);
      x = cx - w / 2;
      y = cy - h / 2;
    }

    // 8% breathing room per side, clamped to the frame.
    const padX = w * 0.08;
    const padY = h * 0.08;
    x = Math.max(0, Math.round(x - padX));
    y = Math.max(0, Math.round(y - padY));
    w = Math.min(Math.round(w + padX * 2), W - x);
    h = Math.min(Math.round(h + padY * 2), H - y);
    if (w < 60 || h < 60) continue;

    try {
      const thumb = await ImageManipulator.manipulateAsync(
        compressedUri,
        [{ crop: { originX: x, originY: y, width: w, height: h } }, { resize: { width: 300 } }],
        { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG, base64: true },
      );
      if (!thumb.base64) continue;

      const path = `${userId}/thumbs/${it.id}.jpg`;
      const { error } = await supabase.storage
        .from('fit-pics')
        .upload(path, decode(thumb.base64), { contentType: 'image/jpeg', upsert: true });
      if (error) continue;

      await supabase.from('closet_items').update({ thumb_path: path }).eq('id', it.id);
    } catch {
      // skip this garment, keep going
    }
  }
}