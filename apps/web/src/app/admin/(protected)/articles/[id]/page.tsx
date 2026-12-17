import { notFound } from "next/navigation";
import { ArticleForm } from "@/components/admin/ArticleForm";
import { getAdminArticleById, listAdminAuthors } from "@/lib/mock-store";

export const dynamic = "force-dynamic";

export default async function EditArticlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const article = getAdminArticleById(id);

  if (!article) {
    notFound();
  }

  const { items: activeAuthors } = listAdminAuthors({
    status: "active",
    page: 1,
    pageSize: 100,
  });

  return (
    <ArticleForm
      mode="edit"
      activeAuthors={activeAuthors}
      article={article}
    />
  );
}
