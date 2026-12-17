import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { AtlasProvider } from "@/components/AtlasProvider";
import { MobileBottomNav } from "@/components/MobileBottomNav";
import { TopNav } from "@/components/TopNav";
import { APP_VERSION, THEME_KEY } from "@/lib/types";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "刷题图鉴",
    template: "%s · 刷题图鉴",
  },
  description: "在浏览器里练习单选、多选和填空，导入自己的题库，并把错题收成带间隔复习的勘误页。",
  applicationName: "刷题图鉴",
};

export const viewport: Viewport = {
  themeColor: "#221c17",
  width: "device-width",
  initialScale: 1,
};

const themeInit = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});if(t==='dark'){document.documentElement.dataset.theme='dark';}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Newsreader:ital,wght@0,500;1,450;1,550&family=Noto+Sans+SC:wght@400;500;600&family=Noto+Serif+SC:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
      </head>
      <body>
        <a className="skip" href="#main">
          跳到内容
        </a>
        <AtlasProvider>
          <div className="shell">
            <Link className="spine" href="/" aria-label="刷题图鉴首页">
              <span className="spine-title">刷题图鉴</span>
              <span className="spine-ver">{APP_VERSION}</span>
            </Link>
            <div className="sheet">
              <TopNav />
              <main id="main" className="wrap">
                {children}
              </main>
              <footer className="colophon">
                <p>刷题图鉴 · 目录 {APP_VERSION}。题库、错题和笔记只留在这台浏览器里。</p>
              </footer>
              <MobileBottomNav />
            </div>
          </div>
        </AtlasProvider>
      </body>
    </html>
  );
}
