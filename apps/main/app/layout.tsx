import type { Metadata } from "next";
import localFont from "next/font/local";
import { Inter, Manrope } from "next/font/google";
import { cn } from "@/lib/utils";
import "./globals.css";
import { NavBar } from "../components/navbar";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const arial = localFont({
  src: "./fonts/Arial.ttf",
  variable: "--font-arial",
});

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
});

export const metadata: Metadata = {
  title: "MediSynth — Your unified medical history",
  description:
    "MediSynth turns scattered reports, prescriptions, and test results into one secure, AI-organized medical history for patients and doctors.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={cn(
          arial.className,
          inter.variable,
          manrope.variable,
          "antialiased",
        )}
      >
        <NavBar />
        {children}
      </body>
    </html>
  );
}
