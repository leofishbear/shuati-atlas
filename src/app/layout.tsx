import type { Metadata, Viewport } from "next";
import { AtlasProvider } from "@/components/AtlasProvider";
import { MobileBottomNav } from "@/components/MobileBottomNav";
import { RouteProgress } from "@/components/RouteProgress";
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
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "刷题图鉴",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8f9fa" },
    { media: "(prefers-color-scheme: dark)", color: "#111214" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const themeInit = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});if(t==='dark'){document.documentElement.dataset.theme='dark';}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        <a className="skip" href="#main">
          跳到内容
        </a>
        <AtlasProvider>
          <div className="shell">
            <div className="sheet">
              <RouteProgress />
              <TopNav />
              <main id="main" className="wrap">
                {children}
              </main>
              <footer className="colophon">
                <p>
                  刷题图鉴 {APP_VERSION} · 数据仅保存在当前浏览器本地，清理缓存会丢失，建议定期前往{" "}
                  <a className="text-link" href="/import">
                    导入与备份
                  </a>{" "}
                  导出备份。
                </p>
              </footer>
              <MobileBottomNav />
            </div>
          </div>
        </AtlasProvider>
      </body>
    </html>
  );
}
