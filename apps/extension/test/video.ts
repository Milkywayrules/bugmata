/** The color of a video at every fifteenth of a second. Runs in the page with the video. */
export async function colorsOf(video: HTMLVideoElement): Promise<string[]> {
  const context = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })!;
  const colors: string[] = [];
  for (let at = 0.01; at < video.duration; at += 1 / 15) {
    const there = new Promise((resolve) => {
      video.addEventListener("seeked", resolve, { once: true });
    });
    video.currentTime = at;
    await there;
    context.drawImage(video, 0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
    if (red > 60 && green < red / 2 && blue < red / 2) colors.push("red");
    else colors.push(red + green + blue < 60 ? "black" : "light");
  }
  return colors;
}

/** The colors in their order, each named once. */
export const inShort = (colors: string[]) => colors.filter((color, at) => color !== colors[at - 1]);
