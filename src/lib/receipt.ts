/**
 * Pick or take a receipt photo and shrink it to a JPEG data URI small enough to
 * store in the Realtime Database (rules allow < 1,000,000 characters).
 */
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const MAX_CHARS = 900_000;

async function shrink(uri: string, width: number, compress: number): Promise<string | null> {
  const ctx = ImageManipulator.manipulate(uri);
  ctx.resize({ width });
  const image = await ctx.renderAsync();
  const result = await image.saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
  return result.base64 ? `data:image/jpeg;base64,${result.base64}` : null;
}

export async function pickReceipt(source: 'camera' | 'library'): Promise<string | null> {
  if (source === 'camera' && Platform.OS !== 'web') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error('Camera permission is needed to take a receipt photo.');
  } else if (Platform.OS !== 'web') {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) throw new Error('Photo access is needed to attach a receipt.');
  }

  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: false };
  const result =
    source === 'camera' && Platform.OS !== 'web'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;

  const uri = result.assets[0].uri;
  // Try progressively smaller versions until it fits.
  for (const [width, compress] of [
    [1100, 0.55],
    [900, 0.45],
    [700, 0.4],
    [500, 0.35],
  ] as const) {
    const data = await shrink(uri, width, compress);
    if (data && data.length < MAX_CHARS) return data;
  }
  throw new Error('That photo is too large to attach. Try a closer, simpler shot.');
}
