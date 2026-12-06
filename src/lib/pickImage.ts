import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';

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
