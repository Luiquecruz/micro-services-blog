import { SiteFooter } from "@/components/blog/SiteFooter";
import { SiteHeader } from "@/components/blog/SiteHeader";

export default function BlogLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="flex min-h-full flex-col bg-paper text-ink">
      <a href="#conteudo-principal" className="skip-link">
        Pular para o conteúdo principal
      </a>
      <SiteHeader />
      <main id="conteudo-principal" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
