import React from "react";

export const COLORS = {
  bg: "#0d1117",
  panel: "#161b22",
  border: "#30363d",
  text: "#e6edf3",
  dim: "#8b949e",
  green: "#3fb950",
  cyan: "#39c5cf",
  pink: "#ff6b9d",
  orange: "#ffa657",
  purple: "#a371f7",
  red: "#f85149",
};

export const fontMono =
  "'SF Mono', 'JetBrains Mono', 'Fira Code', ui-monospace, monospace";
export const fontSans =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

// ---------------- Terminal ----------------
export const Terminal: React.FC<{
  title?: string;
  lines: { text: string; color?: string; delay?: number }[];
  width?: number;
}> = ({ title = "terminal", lines, width = 980 }) => {
  return (
    <div
      style={{
        width,
        background: "#0b0f14",
        border: `1px solid ${COLORS.border}`,
        borderRadius: 12,
        overflow: "hidden",
        boxShadow: "0 20px 60px rgba(0,0,0,0.5)",
        fontFamily: fontMono,
        fontSize: 20,
        lineHeight: 1.7,
      }}
    >
      <div
        style={{
          background: "#161b22",
          padding: "10px 16px",
          display: "flex",
          alignItems: "center",
          gap: 8,
          borderBottom: `1px solid ${COLORS.border}`,
        }}
      >
        {["#ff5f56", "#ffbd2e", "#27c93f"].map((c) => (
          <div
            key={c}
            style={{ width: 12, height: 12, borderRadius: 6, background: c }}
          />
        ))}
        <div style={{ color: COLORS.dim, fontSize: 15, marginLeft: 8 }}>
          {title}
        </div>
      </div>
      <div style={{ padding: "18px 22px" }}>
        {lines.map((l, i) => (
          <TypeLine key={i} {...l} index={i} />
        ))}
      </div>
    </div>
  );
};

const TypeLine: React.FC<{
  text: string;
  color?: string;
  delay?: number;
  index: number;
}> = ({ text, color = COLORS.text, delay = 0, index }) => {
  return (
    <div style={{ color, whiteSpace: "pre-wrap" }}>
      <Typewriter text={text} delay={delay + index * 12} speed={14} />
    </div>
  );
};

export const Typewriter: React.FC<{
  text: string;
  delay?: number;
  speed?: number;
}> = ({ text, delay = 0, speed = 14 }) => {
  const [count, setCount] = React.useState(0);
  const [started, setStarted] = React.useState(false);
  React.useEffect(() => {
    const t1 = setTimeout(() => setStarted(true), delay * 1000);
    return () => clearTimeout(t1);
  }, [delay]);
  React.useEffect(() => {
    if (!started) return;
    if (count >= text.length) return;
    const t2 = setTimeout(() => setCount((c) => c + 1), speed);
    return () => clearTimeout(t2);
  }, [started, count, text, speed]);
  return <span>{text.slice(0, count)}</span>;
};

// ---------------- Scene shell ----------------
export const SceneShell: React.FC<{
  kicker?: string;
  title?: string;
  subtitle?: string;
  children?: React.ReactNode;
}> = ({ kicker, title, subtitle, children }) => {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 18,
        padding: "0 80px",
      }}
    >
      {kicker && (
        <div
          style={{
            color: COLORS.cyan,
            fontFamily: fontMono,
            fontSize: 22,
            letterSpacing: 5,
          }}
        >
          {kicker}
        </div>
      )}
      {title && (
        <div
          style={{
            color: COLORS.text,
            fontSize: 58,
            fontWeight: 800,
            textAlign: "center",
            fontFamily: fontSans,
          }}
        >
          {title}
        </div>
      )}
      {subtitle && (
        <div
          style={{
            color: COLORS.dim,
            fontSize: 24,
            textAlign: "center",
            fontFamily: fontSans,
            maxWidth: 1200,
          }}
        >
          {subtitle}
        </div>
      )}
      {children}
    </div>
  );
};

// ---------------- Persona card ----------------
export const PersonaCard: React.FC<{
  name: string;
  role: string;
  color: string;
  finding: string;
  severity: string;
}> = ({ name, role, color, finding, severity }) => {
  const sevColor =
    severity === "CRITICAL"
      ? COLORS.red
      : severity === "MAJOR"
        ? COLORS.orange
        : COLORS.dim;
  return (
    <div
      style={{
        background: COLORS.panel,
        border: `1px solid ${COLORS.border}`,
        borderRadius: 14,
        padding: "26px 30px",
        width: 820,
        fontFamily: fontSans,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <div
          style={{
            width: 14,
            height: 14,
            borderRadius: 7,
            background: color,
            boxShadow: `0 0 18px ${color}`,
          }}
        />
        <div style={{ fontSize: 30, fontWeight: 800, color: color }}>{name}</div>
        <div style={{ fontSize: 18, color: COLORS.dim, marginLeft: 8 }}>
          {role}
        </div>
      </div>
      <div
        style={{
          marginTop: 16,
          fontSize: 21,
          color: COLORS.text,
          lineHeight: 1.5,
        }}
      >
        "{finding}"
      </div>
      <div
        style={{
          marginTop: 14,
          display: "inline-block",
          padding: "5px 14px",
          borderRadius: 6,
          background: `${sevColor}22`,
          color: sevColor,
          fontFamily: fontMono,
          fontSize: 17,
          fontWeight: 700,
        }}
      >
        {severity}
      </div>
    </div>
  );
};

// ---------------- Cost row ----------------
export const CostRow: React.FC<{ label: string; value: string }> = ({
  label,
  value,
}) => (
  <div
    style={{
      display: "flex",
      justifyContent: "space-between",
      width: 680,
      padding: "14px 22px",
      background: COLORS.panel,
      border: `1px solid ${COLORS.border}`,
      borderRadius: 8,
      fontFamily: fontMono,
      fontSize: 21,
    }}
  >
    <span style={{ color: COLORS.dim }}>{label}</span>
    <span style={{ color: COLORS.green, fontWeight: 700 }}>{value}</span>
  </div>
);
