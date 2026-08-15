import React from "react";
import {
  AbsoluteFill,
  Audio,
  Sequence,
  staticFile,
  useCurrentFrame,
  interpolate,
} from "remotion";
import {
  COLORS,
  Terminal,
  SceneShell,
  PersonaCard,
  CostRow,
  fontMono,
  fontSans,
  Typewriter,
} from "./components";
import { SCENES, TOTAL_DURATION_FRAMES } from "./timings";

const BG: React.FC = () => (
  <AbsoluteFill
    style={{
      background: "linear-gradient(160deg, #0d1117 0%, #0f1225 50%, #150f2e 100%)",
    }}
  />
);

const Vignette: React.FC = () => (
  <AbsoluteFill
    style={{
      background:
        "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%)",
    }}
  />
);

const ProgressBar: React.FC = () => {
  const frame = useCurrentFrame();
  const p = frame / TOTAL_DURATION_FRAMES;
  return (
    <div
      style={{
        position: "absolute",
        bottom: 0,
        left: 0,
        width: `${p * 100}%`,
        height: 5,
        background: `linear-gradient(90deg, ${COLORS.cyan}, ${COLORS.purple}, ${COLORS.pink})`,
      }}
    />
  );
};

// ---------------- SCENE 1: INTRO ----------------
const Intro: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = interpolate(frame, [0, 20], [0, 1], { extrapolateRight: "clamp" });
  const chips = interpolate(frame, [45, 80], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
      <Audio src={staticFile("scene1_intro.mp3")} />
      <div style={{ opacity: fade, textAlign: "center" }}>
        <div
          style={{
            fontSize: 30,
            color: COLORS.dim,
            fontFamily: fontMono,
            letterSpacing: 6,
            marginBottom: 20,
          }}
        >
          IIT MADRAS RESEARCH AGENTS HACK
        </div>
        <div
          style={{
            fontSize: 100,
            fontWeight: 900,
            color: COLORS.text,
            fontFamily: fontSans,
            textShadow: `0 0 70px ${COLORS.green}44`,
          }}
        >
          PaperRaid
        </div>
        <div
          style={{
            fontSize: 28,
            color: COLORS.green,
            marginTop: 14,
            fontFamily: fontMono,
          }}
        >
          raid your paper before the reviewers do
        </div>
        <div
          style={{
            marginTop: 46,
            opacity: chips,
            display: "flex",
            gap: 16,
            justifyContent: "center",
            flexWrap: "wrap",
            maxWidth: 1300,
          }}
        >
          {["📄 DESK REJECTION", "🔍 METHODOLOGY", "⚔️ OVERCLAIMS", "🧪 REPRODUCIBILITY"].map(
            (t) => (
              <div
                key={t}
                style={{
                  background: COLORS.panel,
                  border: `1px solid ${COLORS.border}`,
                  borderRadius: 10,
                  padding: "12px 22px",
                  color: COLORS.text,
                  fontFamily: fontMono,
                  fontSize: 19,
                }}
              >
                {t}
              </div>
            )
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------- SCENE 2: WHAT IS PAPERRAID ----------------
const What: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = interpolate(frame, [0, 15], [0, 1], { extrapolateRight: "clamp" });
  const personas = [
    { n: "METHODOLOGIST", c: COLORS.green, r: "stats prof" },
    { n: "DOMAIN EXPERT", c: COLORS.cyan, r: "field specialist" },
    { n: "SKEPTIC", c: COLORS.pink, r: "claim hunter" },
    { n: "REPRO AUDITOR", c: COLORS.orange, r: "where's the code?" },
    { n: "META-REVIEWER", c: COLORS.purple, r: "editor" },
  ];
  return (
    <SceneShell>
      <Audio src={staticFile("scene2_what.mp3")} />
      <div style={{ opacity: fade, textAlign: "center" }}>
        <div
          style={{
            color: COLORS.cyan,
            fontFamily: fontMono,
            fontSize: 22,
            letterSpacing: 5,
          }}
        >
          AN MCP SERVER
        </div>
        <div
          style={{
            color: COLORS.text,
            fontSize: 52,
            fontWeight: 800,
            marginTop: 14,
            fontFamily: fontSans,
          }}
        >
          Your AI agent becomes a review panel
        </div>
        <div
          style={{
            marginTop: 40,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            alignItems: "center",
          }}
        >
          {personas.map((p, i) => (
            <div
              key={p.n}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                background: COLORS.panel,
                border: `1px solid ${COLORS.border}`,
                borderRadius: 10,
                padding: "10px 26px",
                width: 620,
                opacity: interpolate(frame, [i * 12 + 15, i * 12 + 40], [0, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }),
              }}
            >
              <div
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 6,
                  background: p.c,
                  boxShadow: `0 0 14px ${p.c}`,
                }}
              />
              <div style={{ color: p.c, fontFamily: fontMono, fontSize: 22, fontWeight: 700 }}>
                {p.n}
              </div>
              <div style={{ color: COLORS.dim, fontSize: 18, marginLeft: "auto" }}>
                {p.r}
              </div>
            </div>
          ))}
        </div>
      </div>
    </SceneShell>
  );
};

// ---------------- SCENE 3: INSTALL ----------------
const Install: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <SceneShell kicker="SETUP" title="One command. Zero keys.">
      <Audio src={staticFile("scene3_install.mp3")} />
      <Terminal
        title="setup"
        lines={[
          { text: "$ npm install -g paperraid", color: COLORS.green },
          { text: "added 1 package in 2s", color: COLORS.dim, delay: 1.2 },
          { text: "" },
          { text: "$ claude mcp add paperraid -- npx -y paperraid", color: COLORS.green, delay: 2.4 },
          { text: "✓ Connected to paperraid MCP server", color: COLORS.green, delay: 4.6 },
          { text: "  tools: extract_paper, get_reviewer, save_findings,", color: COLORS.dim, delay: 5.4 },
          { text: "         get_meta_rubric, save_meta_verdict, generate_report", color: COLORS.dim, delay: 6.0 },
        ]}
      />
    </SceneShell>
  );
};

// ---------------- SCENE 4: EXTRACT ----------------
const Extract: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <SceneShell kicker="STEP 1" title="Extract the paper">
      <Audio src={staticFile("scene4_extract.mp3")} />
      <Terminal
        title="review"
        lines={[
          { text: "> review demo_input/paper.pdf", color: COLORS.green },
          { text: "⚙ extract_paper { path: paper.pdf }", color: COLORS.cyan, delay: 0.8 },
          { text: "✓ session created: pr-202608150848553", color: COLORS.green, delay: 2.6 },
          { text: "  pages: 14", color: COLORS.text, delay: 3.4 },
          { text: "  words: 5,130", color: COLORS.text, delay: 3.9 },
          { text: "  sections: Abstract, Introduction, Architecture,", color: COLORS.text, delay: 4.4 },
          { text: "            Conclusion, References", color: COLORS.text, delay: 4.9 },
          { text: "✓ paper ready. swarm begins.", color: COLORS.purple, delay: 5.8 },
        ]}
      />
    </SceneShell>
  );
};

// ---------------- SCENE 5: METHODOLOGIST ----------------
const Methodologist: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <SceneShell kicker="PERSONA 1/4" title="Methodologist">
      <Audio src={staticFile("scene5_methodologist.mp3")} />
      <div style={{ opacity: interpolate(frame, [10, 35], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}>
        <PersonaCard
          name="Methodologist"
          role="strict stats professor"
          color={COLORS.green}
          severity="CRITICAL"
          finding="Evaluation claims are asserted, never measured. No variance, no significance tests, no ablations. The baseline is named but never defined."
        />
      </div>
    </SceneShell>
  );
};

// ---------------- SCENE 6: DOMAIN EXPERT + SELF-CORRECTION ----------------
const DomainExpert: React.FC = () => {
  const frame = useCurrentFrame();
  const cardFade = interpolate(frame, [15, 40], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const termFade = interpolate(frame, [60, 85], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <SceneShell kicker="PERSONA 2/4 + LIVE SELF-CORRECTION" title="Domain Expert">
      <Audio src={staticFile("scene6_domain.mp3")} />
      <div style={{ opacity: cardFade }}>
        <PersonaCard
          name="Domain Expert"
          role="field specialist"
          color={COLORS.cyan}
          severity="CRITICAL"
          finding="Curve25519 cannot produce the Ed25519 signature x402 requires. Cryptographic key confusion in the orchestration flow."
        />
      </div>
      <div style={{ opacity: termFade, marginTop: 20 }}>
        <Terminal
          title="validation"
          width={760}
          lines={[
            { text: "✗ save_findings failed: missing title, severity, suggestion", color: COLORS.red },
            { text: "  at findings[0]", color: COLORS.red, delay: 0.7 },
            { text: "→ agent reads error, fixes payload, resubmits", color: COLORS.orange, delay: 2.2 },
            { text: "✓ save_findings saved 6 findings (domain-expert)", color: COLORS.green, delay: 4.2 },
          ]}
        />
      </div>
    </SceneShell>
  );
};

// ---------------- SCENE 7: SKEPTIC + REPRO ----------------
const Skeptic: React.FC = () => {
  const frame = useCurrentFrame();
  const s1 = interpolate(frame, [8, 30], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const s2 = interpolate(frame, [40, 62], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <SceneShell kicker="PERSONAS 3-4/4" title="Skeptic + Reproducibility">
      <Audio src={staticFile("scene7_skeptic.mp3")} />
      <div style={{ opacity: s1 }}>
        <PersonaCard
          name="Skeptic"
          role="adversarial claim hunter"
          color={COLORS.pink}
          severity="CRITICAL"
          finding="'Closes two attack vectors' is an unsupported security guarantee. No adversarial test, no proof, no security review."
        />
      </div>
      <div style={{ opacity: s2, marginTop: 20 }}>
        <PersonaCard
          name="Reproducibility Auditor"
          role="where's the code?"
          color={COLORS.orange}
          severity="CRITICAL"
          finding="Zero artifacts. No code, no dataset, no environment. Nothing to run, nothing to verify."
        />
      </div>
    </SceneShell>
  );
};

// ---------------- SCENE 8: META VERDICT ----------------
const Meta: React.FC = () => {
  const frame = useCurrentFrame();
  const verdict = interpolate(frame, [18, 45], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <SceneShell kicker="META-REVIEWER" title="24 findings converge">
      <Audio src={staticFile("scene8_meta.mp3")} />
      <div style={{ opacity: verdict, textAlign: "center" }}>
        <div
          style={{
            fontSize: 90,
            fontWeight: 900,
            color: COLORS.orange,
            fontFamily: fontSans,
            textShadow: `0 0 60px ${COLORS.orange}55`,
          }}
        >
          MAJOR REVISION
        </div>
        <div
          style={{
            marginTop: 26,
            color: COLORS.dim,
            fontSize: 24,
            fontFamily: fontMono,
          }}
        >
          verdict: 24 findings | 12 critical
        </div>
        <div
          style={{
            marginTop: 36,
            display: "flex",
            gap: 12,
            justifyContent: "center",
            flexWrap: "wrap",
            maxWidth: 1300,
          }}
        >
          {[
            "Fix Curve25519/Ed25519",
            "Real Solana finality",
            "Drop unmeasured claims",
            "Publish artifacts",
            "Split inherited vs contributed",
          ].map((p, i) => (
            <div
              key={p}
              style={{
                background: COLORS.panel,
                border: `1px solid ${COLORS.border}`,
                borderRadius: 10,
                padding: "12px 20px",
                color: COLORS.text,
                fontFamily: fontMono,
                fontSize: 19,
                opacity: interpolate(frame, [40 + i * 10, 60 + i * 10], [0, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }),
              }}
            >
              {i + 1}. {p}
            </div>
          ))}
        </div>
      </div>
    </SceneShell>
  );
};

// ---------------- SCENE 9: REPORT ----------------
const Report: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <SceneShell kicker="OUTPUT" title="Full report, one command">
      <Audio src={staticFile("scene9_report.mp3")} />
      <Terminal
        title="generate_report"
        lines={[
          { text: "⚙ generate_report { session_id, out_dir }", color: COLORS.cyan },
          { text: "✓ paperraid_report.md  (27 KB)", color: COLORS.green, delay: 1.0 },
          { text: "✓ paperraid_report.json (30 KB)", color: COLORS.green, delay: 1.7 },
          { text: "  findings: 24 | verdict: Major Revision", color: COLORS.text, delay: 2.6 },
          { text: "  severity: 12 critical | 10 major | 2 minor", color: COLORS.text, delay: 3.4 },
        ]}
      />
      <div
        style={{
          marginTop: 22,
          color: COLORS.dim,
          fontSize: 20,
          fontFamily: fontMono,
        }}
      >
        every finding: severity + exact quote + concrete suggestion
      </div>
    </SceneShell>
  );
};

// ---------------- SCENE 10: OUTRO ----------------
const Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = interpolate(frame, [0, 18], [0, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
      <Audio src={staticFile("scene10_outro.mp3")} />
      <div style={{ opacity: fade, textAlign: "center" }}>
        <div
          style={{
            color: COLORS.text,
            fontSize: 46,
            fontWeight: 800,
            fontFamily: fontSans,
          }}
        >
          The best part?
        </div>
        <div style={{ marginTop: 36, display: "flex", flexDirection: "column", gap: 12, alignItems: "center" }}>
          <CostRow label="API keys" value="$0.00" />
          <CostRow label="server-side LLM calls" value="$0.00" />
          <CostRow label="per review" value="$0.00" />
        </div>
        <div
          style={{
            marginTop: 44,
            fontSize: 28,
            color: COLORS.green,
            fontFamily: fontMono,
          }}
        >
          your agent's own model does the thinking
        </div>
        <div
          style={{
            marginTop: 40,
            fontSize: 34,
            fontWeight: 800,
            color: COLORS.text,
            fontFamily: fontSans,
          }}
        >
          Raid your paper. <span style={{ color: COLORS.pink }}>Before the reviewers do.</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------- MAIN ----------------
export const DemoVideo: React.FC = () => {
  const [s1, s2, s3, s4, s5, s6, s7, s8, s9, s10] = SCENES;
  return (
    <AbsoluteFill>
      <BG />
      {/* background music, looped, low volume */}
      <Audio src={staticFile("music.mp3")} loop volume={0.14} />
      <Sequence from={s1.startFrame} durationInFrames={s1.durationFrames}>
        <Intro />
      </Sequence>
      <Sequence from={s2.startFrame} durationInFrames={s2.durationFrames}>
        <What />
      </Sequence>
      <Sequence from={s3.startFrame} durationInFrames={s3.durationFrames}>
        <Install />
      </Sequence>
      <Sequence from={s4.startFrame} durationInFrames={s4.durationFrames}>
        <Extract />
      </Sequence>
      <Sequence from={s5.startFrame} durationInFrames={s5.durationFrames}>
        <Methodologist />
      </Sequence>
      <Sequence from={s6.startFrame} durationInFrames={s6.durationFrames}>
        <DomainExpert />
      </Sequence>
      <Sequence from={s7.startFrame} durationInFrames={s7.durationFrames}>
        <Skeptic />
      </Sequence>
      <Sequence from={s8.startFrame} durationInFrames={s8.durationFrames}>
        <Meta />
      </Sequence>
      <Sequence from={s9.startFrame} durationInFrames={s9.durationFrames}>
        <Report />
      </Sequence>
      <Sequence from={s10.startFrame} durationInFrames={s10.durationFrames}>
        <Outro />
      </Sequence>
      <Vignette />
      <ProgressBar />
    </AbsoluteFill>
  );
};
