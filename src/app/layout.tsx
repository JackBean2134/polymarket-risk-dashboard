import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Polymarket Risk & Analytics Terminal",
  description:
    "Real-time Polymarket prediction market monitoring, orderbook liquidity analytics, and automated pre-trade/portfolio risk control dashboard.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="antialiased min-h-screen bg-[#070b14] text-slate-100">
        {children}
      </body>
    </html>
  );
}
