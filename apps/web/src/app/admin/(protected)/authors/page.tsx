import { AuthorsManager } from "@/components/admin/AuthorsManager";
import { listAdminAuthors } from "@/lib/mock-store";

export const dynamic = "force-dynamic";

export default function AdminAuthorsPage() {
  const initialData = listAdminAuthors({ page: 1, pageSize: 20 });

  return <AuthorsManager initialData={initialData} />;
}
