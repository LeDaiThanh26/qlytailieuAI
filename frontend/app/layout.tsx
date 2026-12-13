import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

const font = Inter({
  variable: "--font-app",
  subsets: ["latin", "vietnamese"],
});

export const metadata: Metadata = {
  title: "DocAI – Quản lý & khai thác tài liệu",
  description: "Lưu trữ, tìm kiếm ngữ nghĩa và hỏi đáp AI trên tài liệu của bạn",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${font.variable} h-full antialiased`}>
      <body className="h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
