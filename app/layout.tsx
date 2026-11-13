import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";
import { RegistrarServiceWorker, SemConexao } from "@/components/SemConexao";

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Sobra",
  description: "Quanto sobrou este mês?",
  applicationName: "Sobra",
  appleWebApp: { capable: true, title: "Sobra", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F1E8" },
    { media: "(prefers-color-scheme: dark)", color: "#1A1916" },
  ],
};

/**
 * Aplica o tema antes da pintura para não piscar.
 * Preferência em localStorage "sobra-tema" (auto | claro | escuro); padrão: seguir o sistema.
 * Também o menu lateral recolhido ("sobra-menu" = fechado → <html data-menu="fechado">).
 */
const temaScript = `(function(){try{var d=document.documentElement,m=window.matchMedia('(prefers-color-scheme: dark)');function a(){var t='auto';try{t=localStorage.getItem('sobra-tema')||'auto'}catch(e){}d.classList.toggle('dark',t==='escuro'||(t==='auto'&&m.matches))}a();m.addEventListener('change',a);try{if(localStorage.getItem('sobra-menu')==='fechado')d.dataset.menu='fechado'}catch(e){}}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${archivo.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: temaScript }} />
      </head>
      <body className="min-h-full bg-fundo text-texto">
        {children}
        <SemConexao />
        <RegistrarServiceWorker />
      </body>
    </html>
  );
}
