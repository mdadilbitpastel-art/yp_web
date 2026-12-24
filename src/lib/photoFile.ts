// Same list as the profile page's photo picker (ProfileImageCard).
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/** For the file input: pickers still let users choose "All files". */
export const PHOTO_ACCEPT = PHOTO_TYPES.join(",");

export const PHOTO_TYPE_MESSAGE =
  "Only JPG, PNG, WebP, and GIF images are allowed";
export const PHOTO_UNREADABLE_MESSAGE =
  "This image could not be opened. Please choose another photo.";

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const checkImageOpens = (src: string) =>
  new Promise<void>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("Image could not be decoded"));
    image.src = src;
  });

/**
 * Returns a data URL that is safe to open in the crop window. Rejects with an
 * Error whose message can be shown to the user.
 *
 * `file.type` only reflects the file name, so a text file renamed to .jpg
 * passes the type check; the image is also opened once, because the crop
 * window stays black without any error for a file it cannot draw.
 */
export async function loadPhotoForCrop(file: File): Promise<string> {
  if (!PHOTO_TYPES.includes(file.type)) throw new Error(PHOTO_TYPE_MESSAGE);
  try {
    const src = await readAsDataUrl(file);
    await checkImageOpens(src);
    return src;
  } catch {
    throw new Error(PHOTO_UNREADABLE_MESSAGE);
  }
}
