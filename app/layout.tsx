import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, JetBrains_Mono, Outfit } from "next/font/google";
import "./globals.css";

const body = Outfit({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--f-body" });
const display = Bricolage_Grotesque({ subsets: ["latin"], weight: ["600", "700", "800"], variable: "--f-display" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--f-mono" });

export const metadata: Metadata = {
  title: "Popote",
  description: "Plats, planning et courses de la semaine, en famille.",
  appleWebApp: { capable: true, title: "Popote", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#13251D",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

const NO_ZOOM = `(function(){var s=function(e){e.preventDefault()};["gesturestart","gesturechange","gestureend"].forEach(function(t){document.addEventListener(t,s,{passive:false})});document.addEventListener("touchmove",function(e){if(e.touches.length>1)e.preventDefault()},{passive:false})})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${body.variable} ${display.variable} ${mono.variable}`}>
      <body>
        <script dangerouslySetInnerHTML={{ __html: NO_ZOOM }} />
        {children}
      </body>
    </html>
  );
}
