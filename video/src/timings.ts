// Scene timings computed from actual voiceover clip durations (ffprobe, Aug 15 2026)
// Each scene = voiceover duration + small padding, so visuals always match audio.
export const SCENE_DURATIONS_SEC = [
  17.8, // 1 intro  (16.61 + pad)
  20.6, // 2 what   (19.44 + pad)
  18.4, // 3 install(17.21 + pad)
  17.2, // 4 extract(15.98 + pad)
  19.1, // 5 method (17.86 + pad)
  24.2, // 6 domain (22.99 + pad)
  17.2, // 7 skeptic(16.03 + pad)
  13.3, // 8 meta   (12.14 + pad)
  13.3, // 9 report (12.14 + pad)
  17.4, // 10 outro (16.18 + pad)
];

export const FPS = 30;

export const SCENES = (() => {
  let start = 0;
  const out = SCENE_DURATIONS_SEC.map((dur) => {
    const s = { startFrame: start * FPS, durationFrames: dur * FPS };
    start += dur;
    return s;
  });
  return out;
})();

export const TOTAL_DURATION_FRAMES = Math.round(
  SCENES[SCENES.length - 1].startFrame + SCENES[SCENES.length - 1].durationFrames
);
export const TOTAL_DURATION_SEC = TOTAL_DURATION_FRAMES / FPS;
