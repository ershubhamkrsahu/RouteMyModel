import { ImageResponse } from "next/og";

export const alt = "RouteMyModel model inference control plane";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "72px",
        color: "#f4f4f5",
        background:
          "radial-gradient(ellipse at 72% 0%, #123b32 0%, #111a1b 42%, #07090d 78%)",
        fontFamily: "sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 18,
          color: "#6ee7b7",
          fontSize: 24,
          fontWeight: 700,
        }}
      >
        <div
          style={{
            width: 52,
            height: 52,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 14,
            border: "1px solid #16845f",
            background: "#10372d",
          }}
        >
          RM
        </div>
        ROUTEMYMODEL
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            fontSize: 64,
            lineHeight: 1.08,
            fontWeight: 700,
            letterSpacing: -2,
          }}
        >
          <span>Model inference,</span>
          <span>under control.</span>
        </div>
        <div style={{ fontSize: 25, color: "#a1a1aa" }}>
          Route models. Validate artifacts. Run inference.
        </div>
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: 18,
          color: "#71717a",
        }}
      >
        <span>WORKSPACE ISOLATION</span>
        <span>OPENAI COMPATIBLE</span>
        <span>ARTIFACT QUARANTINE</span>
      </div>
    </div>,
    { ...size },
  );
}
