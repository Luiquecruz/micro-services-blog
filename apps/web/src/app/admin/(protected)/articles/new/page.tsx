import type { Metadata } from "next";
import { ArticleForm } from "@/components/admin/ArticleForm";
import { listAdminAuthors } from "@/lib/mock-store";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Novo artigo",
};

export default function NewArticlePage() {
  const { items: activeAuthors } = listAdminAuthors({
    status: "active",
    page: 1,
    pageSize: 100,
  });

  return <ArticleForm mode="create" activeAuthors={activeAuthors} />;
}
