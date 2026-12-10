import { ImageResponse } from "next/og";

// Home-screen icon: the compass mark from app/icon.svg on the sea colour, as PNG (iOS ignores SVG).
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#09101a" }}>
        <svg width="140" height="140" viewBox="0 0 32 32">
          <circle cx="16" cy="16" r="11" fill="none" stroke="#e6e9ee" strokeOpacity=".55" strokeWidth="1.2" />
          <circle cx="16" cy="16" r="6" fill="none" stroke="#e6e9ee" strokeOpacity=".28" strokeWidth="1" />
          <path d="M16 4.5 18.6 16h-5.2z" fill="#E0B463" />
          <path d="M16 27.5 13.4 16h5.2z" fill="#e6e9ee" fillOpacity=".45" />
        </svg>
      </div>
    ),
    size,
  );
}
