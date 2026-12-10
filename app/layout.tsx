import type { Metadata } from "next";
import Script from "next/script";
import { Geist, Geist_Mono, Spectral } from "next/font/google";
import { SITE } from "@/lib/site";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const spectral = Spectral({
  variable: "--font-spectral",
  subsets: ["latin"],
  weight: ["400", "500"],
  style: ["normal", "italic"],
});

const description =
  "Free GitHub README widgets and repository visualizations. Paste a repo or username: explore code as a map, read its history, and embed live stats, contribution, streak, language and contributor cards in any README.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: "GitVista · See inside any codebase",
  description,
  alternates: { types: { "text/markdown": "/llms.txt" } },
  openGraph: { siteName: "GitVista", type: "website", images: "/api/og", description },
  twitter: { card: "summary_large_image", images: "/api/og" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${spectral.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-sea text-ink">
        {children}
        <Script src="https://www.googletagmanager.com/gtm.js?id=GTM-KJMVSQV3" strategy="afterInteractive" />
        <Script id="gtag-init" strategy="afterInteractive">
          {`window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date());`}
        </Script>
      </body>
    </html>
  );
}
