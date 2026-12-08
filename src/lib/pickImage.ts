import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';

export type PickedMedia = {
  uri: string;
  name: string;
  type: string;
  duration?: number | null;
};

async function normalizeImageAsset(a: ImagePicker.ImagePickerAsset): Promise<ImagePicker.ImagePickerAsset> {
  const mime = a.mimeType ?? '';
  const name = a.fileName ?? '';
  const isHeic = /hei[cf]/i.test(mime) || /\.hei[cf]$/i.test(name) || /\.hei[cf](\?|$)/i.test(a.uri);
  if (!isHeic) return a;

  try {
    const m = await ImageManipulator.manipulateAsync(
      a.uri,
      [{ resize: { width: 1920 } }],
      { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG },
    );
    return {
      ...a,
      uri: m.uri,
      mimeType: 'image/jpeg',
      fileName: name.replace(/\.\w+$/, '') + '.jpg' || 'photo.jpg',
    };
  } catch {
    return a; // manipulator couldn't decode — send original rather than nothing
  }
}

export function mediaFile(a: ImagePicker.ImagePickerAsset, fallback: string): PickedMedia {
  const ext = a.type === 'video' ? 'mp4' : 'jpg';
  return {
    uri: a.uri,
    name: a.fileName ?? `${fallback}.${ext}`,
    type: a.mimeType ?? (a.type === 'video' ? 'video/mp4' : 'image/jpeg'),
    duration: a.duration,
  };
}

/**
 * Picks a single image and normalizes it for upload/display.
 * iPhone photos are often HEIC/HEIF, which many viewers (and our API's
 * `image` validation on web) can't handle — these are re-encoded to JPEG.
 */
export async function pickImageAsset(source: 'library' | 'camera'): Promise<ImagePicker.ImagePickerAsset | null> {
  const r = source === 'camera'
    ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 })
    : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
  const a = r.assets?.[0];
  if (r.canceled || !a) return null;
  return normalizeImageAsset(a);
}

/** Multi-select image picker for event/listing galleries. */
export async function pickImageAssets(max: number): Promise<ImagePicker.ImagePickerAsset[]> {
  const r = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.9,
    allowsMultipleSelection: true,
    selectionLimit: Math.max(1, max),
  });
  if (r.canceled) return [];
  const out: ImagePicker.ImagePickerAsset[] = [];
  for (const a of (r.assets ?? []).slice(0, max)) out.push(await normalizeImageAsset(a));
  return out;
}

/** Single short-cover video picker; duration is in milliseconds when present. */
export async function pickVideoAsset(): Promise<ImagePicker.ImagePickerAsset | null> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 1 });
  const a = r.assets?.[0];
  return r.canceled || !a ? null : a;
}
