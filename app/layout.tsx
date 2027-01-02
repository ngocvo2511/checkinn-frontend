import "./datepicker.css";
import "./otp-input.css";
import type { Metadata } from "next";
import { robotoVariables } from "./fonts/roboto";
import "./globals.css";
import Providers from "./providers";
import LogoutError from "@/components/LogoutError";

export const metadata: Metadata = {
  title: "Tripto - Help Center",
  description: "CheckInn Frontend",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${robotoVariables} antialiased`} suppressHydrationWarning>
        <Providers>{children}<LogoutError /></Providers>
      </body>
    </html>
  );
}
