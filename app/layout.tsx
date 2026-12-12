import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import "./globals.css";
import "./theme-dark.css";
import { AppDialogHost } from "@/components/ui/app-dialog";
import { UndoToastHost } from "@/components/ui/undo-toast";
import { ModuleTransitionHost } from "@/components/layout/ModuleTransitionHost";

// Onest — o'zgaruvchan qalinlik (100–900); lotin (ö ğ ş ç uchun latin-ext) va kirill harflari
const onest = Onest({
  subsets: ["latin", "latin-ext", "cyrillic"],
  display: "swap",
  variable: "--font-onest",
});

export const metadata: Metadata = {
  title: "birtizim",
  description: "birtizim — biznesni boshqarish tizimi",
  applicationName: "birtizim",
  // iPhone'da "Uy ekraniga qo'shish" — app kabi ochiladi (brauzer satrisiz)
  appleWebApp: { capable: true, title: "birtizim", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

// Brauzer/app yuqori satri rangi: yorug' rejimda oq, qorong'ida sidebar rangi
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#373435" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="uz" className={onest.variable} suppressHydrationWarning>
      <head>
        {/* Fokus ramkasi: oxirgi harakat sichqoncha bo'lsa — yashirin, Tab/strelkalar bilan yurilsa — ko'rinadi */}
        <script dangerouslySetInnerHTML={{ __html: "(function(){var d=document.documentElement;d.setAttribute('data-input','pointer');addEventListener('pointerdown',function(){d.setAttribute('data-input','pointer')},true);addEventListener('keydown',function(e){if(/^(Tab|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End|PageUp|PageDown)$/.test(e.key))d.setAttribute('data-input','keyboard')},true)})()" }} />
        {/* PIN qulfi: yoqilgan bo'lsa — har ochilishda (yangilash ham) sahifa chizilishidan oldin yashiriladi (PinGate ochadi) */}
        <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('pf-pin-on')==='1'&&sessionStorage.getItem('pf-pass-once')!=='1')document.documentElement.classList.add('pin-locked')}catch(e){}" }} />
        {/* Tanlangan rejim (pf_theme) chizishdan oldin qo'yiladi — oq miltillash bo'lmasin */}
        <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('pf_theme')==='dark'){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark'}}catch(e){}try{if(localStorage.getItem('pf-perf')!=='glass')document.documentElement.classList.add('lite-glass')}catch(e){document.documentElement.classList.add('lite-glass')}" }} />
      </head>
      <body className="antialiased bg-white text-gray-900">
        {children}
        {/* Tasdiqlash va xabar oynalari (brauzer oynasi o'rniga) */}
        <AppDialogHost />
        {/* Xato amalni 10 soniya içida qaytariş */}
        <UndoToastHost />
        {/* Bölimga kiriş ötişi — sahifa almaşganda ham turadi */}
        <ModuleTransitionHost />
      </body>
    </html>
  );
}
