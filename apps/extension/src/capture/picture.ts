/** What QA draws on a screenshot. Sizes count in pixels of the picture. */
export type Mark =
  | { kind: "cover" | "frame"; x: number; y: number; width: number; height: number }
  | { kind: "line"; points: [number, number][] };

export const COVER_COLOR = "#181719";
/** Red-orange means the bug, and that is what people circle. */
export const LINE_COLOR = "#f64b2b";
export const lineWidth = (pictureWidth: number) => Math.max(3, Math.round(pictureWidth / 300));

/**
 * The picture with everything on it, as one flat image. A box is solid on
 * purpose, because blurred and pixelated text can be recovered.
 */
export async function flatten(picture: Blob, marks: Mark[], most: number): Promise<Blob> {
  const image = await createImageBitmap(picture);
  try {
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d", { alpha: false })!;
    context.drawImage(image, 0, 0);
    context.strokeStyle = LINE_COLOR;
    context.lineWidth = lineWidth(image.width);
    context.lineJoin = context.lineCap = "round";
    // Covers come last, so that nothing drawn later can hide a gap in one.
    for (const mark of marks) {
      if (mark.kind === "frame") context.strokeRect(mark.x, mark.y, mark.width, mark.height);
      if (mark.kind === "line") {
        context.beginPath();
        for (const [x, y] of mark.points) context.lineTo(x, y);
        context.stroke();
      }
    }
    context.fillStyle = COVER_COLOR;
    for (const mark of marks) {
      if (mark.kind !== "cover") continue;
      // Whole pixels, so that no edge lets a little of the text through.
      const [left, top] = [Math.floor(mark.x), Math.floor(mark.y)];
      context.fillRect(
        left,
        top,
        Math.ceil(mark.x + mark.width) - left,
        Math.ceil(mark.y + mark.height) - top,
      );
    }
    const exact = await canvas.convertToBlob({ type: "image/png" });
    if (exact.size <= most) return exact;
    return await canvas.convertToBlob({ type: "image/webp", quality: 0.85 });
  } finally {
    image.close();
  }
}
