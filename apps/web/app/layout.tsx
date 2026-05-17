import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "智能客服 RAG 控制台",
  description: "面向客服知识库的 RAG 流式问答工作台"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
