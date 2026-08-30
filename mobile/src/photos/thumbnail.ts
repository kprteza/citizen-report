import * as ImageManipulator from "expo-image-manipulator";

const THUMB_WIDTH = 120;

/** Resize a camera photo to a small JPEG data URI for local history storage. */
export async function makePhotoThumb(uri: string): Promise<string | undefined> {
  try {
    const result = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: THUMB_WIDTH } }],
      {
        compress: 0.55,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      },
    );
    if (!result.base64) return undefined;
    return `data:image/jpeg;base64,${result.base64}`;
  } catch {
    return undefined;
  }
}
