import { cancelRender, Composition, continueRender, delayRender, staticFile } from "remotion";
import { Promo, totalFrames } from "./Promo";

// Load the brand fonts (copied from the app's @fontsource-variable packages)
// before any frame renders.
const fontHandle = delayRender("Loading Inter and Outfit");
Promise.all(
  [
    ["Inter", "fonts/inter-latin-wght-normal.woff2"],
    ["Outfit", "fonts/outfit-latin-wght-normal.woff2"],
  ].map(async ([family, file]) => {
    const face = new FontFace(family, `url(${staticFile(file)}) format("woff2")`, {
      weight: "100 900",
    });
    await face.load();
    document.fonts.add(face);
  }),
)
  .then(() => continueRender(fontHandle))
  .catch((err) => cancelRender(err));

const FPS = 30;

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="PromoVertical"
        component={Promo}
        durationInFrames={totalFrames(FPS)}
        fps={FPS}
        width={1080}
        height={1920}
      />
      <Composition
        id="PromoLandscape"
        component={Promo}
        durationInFrames={totalFrames(FPS)}
        fps={FPS}
        width={1920}
        height={1080}
      />
    </>
  );
};
