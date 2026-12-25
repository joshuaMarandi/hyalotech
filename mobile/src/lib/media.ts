import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { newId } from "./repo";

/** Longest side of stored photos; enough to see a crop or a face, small on mobile data. */
const MAX_SIDE = 1600;
const QUALITY = 0.7;

function mediaDir(): Directory {
  const dir = new Directory(Paths.document, "media");
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** Copies a temporary file into app storage, so it survives until it is uploaded. */
export function keepFile(uri: string, ext = "jpg"): string {
  const target = new File(mediaDir(), `${newId()}.${ext}`);
  new File(uri).copy(target);
  return target.uri;
}

export type PhotoResult = { uri: string } | { error: "permission" | "cancelled" };

/** Opens the camera, then resizes and compresses the photo before keeping it. */
export async function takePhoto(): Promise<PhotoResult> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return { error: "permission" };
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1, exif: false });
  if (res.canceled || !res.assets[0]) return { error: "cancelled" };
  return shrink(res.assets[0]);
}

/** Picks a photo already on the phone (for example a picture of a receipt or a letter). */
export async function pickPhoto(): Promise<PhotoResult> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return { error: "permission" };
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, exif: false });
  if (res.canceled || !res.assets[0]) return { error: "cancelled" };
  return shrink(res.assets[0]);
}

async function shrink(asset: ImagePicker.ImagePickerAsset): Promise<PhotoResult> {
  const landscape = (asset.width ?? 0) >= (asset.height ?? 0);
  const ctx = ImageManipulator.manipulate(asset.uri).resize(landscape ? { width: MAX_SIDE } : { height: MAX_SIDE });
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ compress: QUALITY, format: SaveFormat.JPEG });
  return { uri: keepFile(saved.uri) };
}

/** Removes a kept file that is no longer needed (e.g. a replaced photo). */
export function deleteFile(uri: string | null | undefined) {
  if (!uri) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // Already gone.
  }
}
