import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

// Be Vietnam Pro: phông thiết kế riêng cho tiếng Việt, dấu thanh rõ và cân đối
const font = Be_Vietnam_Pro({
  variable: "--font-app",
  subsets: ["latin", "latin-ext", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#2563eb",
};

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
