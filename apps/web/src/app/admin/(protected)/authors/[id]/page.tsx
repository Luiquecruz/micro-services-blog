import { notFound } from "next/navigation";
import { AuthorForm } from "@/components/admin/AuthorForm";
import { getAdminAuthorById } from "@/lib/mock-store";

export const dynamic = "force-dynamic";

export default async function EditAuthorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const author = getAdminAuthorById(id);

  if (!author) {
    notFound();
  }

  return <AuthorForm mode="edit" author={author} />;
}
