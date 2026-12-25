import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Toaster } from "@/components/toaster";
import { publicUrl } from "@/server/env";
import "./globals.css";

const archivo = localFont({
  src: "./fonts/archivo.woff2",
  variable: "--font-archivo",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  display: "swap",
});

export const metadata: Metadata = {
  // Só a imagem de compartilhamento depende disto. No uso local não há quem a busque.
  metadataBase: new URL(publicUrl() ?? "http://localhost:3000"),
  title: { default: "Garoupa: finanças pessoais de código aberto", template: "%s | Garoupa" },
  description: "Contas, cartões, gastos fixos, orçamento, metas e investimentos no mesmo lugar. Código aberto, sem anúncios, com seus dados onde você escolher.",
  applicationName: "Garoupa",
  openGraph: { type: "website", siteName: "Garoupa", locale: "pt_BR" },
  appleWebApp: { capable: true, title: "Garoupa", statusBarStyle: "default" },
  formatDetection: { telephone: false, date: false, address: false, email: false },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  // No Android, o teclado encolhe a página, e os botões da janela continuam à vista.
  interactiveWidget: "resizes-content",
};

/**
 * Aplica o tema e o "esconder valores" antes da primeira pintura, para nada piscar.
 * A cor da barra do navegador acompanha o tema escolhido no Garoupa, que pode não ser o do aparelho.
 */
const BOOT = `(function(){var r=document.documentElement,m=matchMedia("(prefers-color-scheme: dark)"),b=document.createElement("meta");b.name="theme-color";document.head.prepend(b);new MutationObserver(p).observe(r,{attributeFilter:["data-theme"]});function p(){b.content=r.dataset.theme==="dark"?"#0c2230":"#dbe8ed"}function s(){var t=null;try{t=localStorage.getItem("tema")}catch(e){}r.dataset.theme=t==="dark"||t==="light"?t:m.matches?"dark":"light";p()}s();m.addEventListener("change",s);try{if(localStorage.getItem("valores")==="ocultos")r.dataset.private=""}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={archivo.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      </head>
      <body className="min-h-dvh font-sans">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
