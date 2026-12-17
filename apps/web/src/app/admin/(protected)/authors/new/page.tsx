import type { Metadata } from "next";
import { AuthorForm } from "@/components/admin/AuthorForm";

export const metadata: Metadata = {
  title: "Novo autor",
};

export default function NewAuthorPage() {
  return <AuthorForm mode="create" />;
}
