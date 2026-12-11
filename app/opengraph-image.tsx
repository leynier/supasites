import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "SupaSites — publish from any agent, review together";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const logo = `data:image/svg+xml;base64,${await readFile(
  join(process.cwd(), "public/logo.svg"),
  "base64",
)}`;

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          background: "linear-gradient(125deg, #121212 55%, #173b2b)",
          color: "#f5f5f5",
          fontFamily: "sans-serif",
          borderTop: "10px solid #3ECF8E",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          {/* next/og embeds the local asset; next/image is not supported here. */}
          <img src={logo} width={72} height={72} alt="" />
          <span style={{ fontSize: 38, fontWeight: 700 }}>SupaSites</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: 76,
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: -3,
            }}
          >
            <span>Publish from any agent.</span>
            <span style={{ color: "#3ECF8E" }}>Review together.</span>
          </div>
          <div style={{ fontSize: 28, color: "#c6d2cc" }}>
            HTML & Markdown · Live comments · Agent replies
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 23, color: "#a1b2a9" }}>
          Built with Supabase
        </div>
      </div>
    ),
    size,
  );
}
