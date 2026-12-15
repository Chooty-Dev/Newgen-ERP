import type { Metadata } from "next";
import { Geist, Geist_Mono, Nunito_Sans, Lora } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import Script from "next/script";
import "./globals.css";
import { cn } from "@/lib/utils";
import GlobalSnowfall from "@/components/Snawfall";
import { ChristmasBoard } from "@/components/ChristmasBoard";
import { FestiveSleepMode } from "@/components/FestiveSleepMode";

const loraHeading = Lora({ subsets: ['latin'], variable: '--font-heading' });

const nunitoSans = Nunito_Sans({ subsets: ['latin'], variable: '--font-sans' });

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Newgen Finance | Multi-Branch FMS",
  description: "Role-based Multi-Branch Financial Management & Ledger System",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("h-full", "antialiased", geistSans.variable, geistMono.variable, "font-sans", nunitoSans.variable)}
    >
      <body className="min-h-full flex flex-col">
        <Script
          id="theme-initializer"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              try {
                var t = localStorage.getItem("theme");
                if (t === "dark" || (!t && window.matchMedia("(prefers-color-scheme: dark)").matches)) {
                  document.documentElement.classList.add("dark");
                  document.documentElement.style.colorScheme = "dark";
                } else {
                  document.documentElement.classList.remove("dark");
                  document.documentElement.style.colorScheme = "light";
                }
              } catch (e) {}
            `,
          }}
        />
        <TooltipProvider>
          {children}
        </TooltipProvider>
        <ChristmasBoard />
        <GlobalSnowfall />
        <FestiveSleepMode />
      </body>
    </html>
  );
}

