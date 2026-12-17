export type AuthorStatus = "active" | "inactive";

export interface Author {
  id: string;
  name: string;
  slug: string;
  bio: string | null;
  avatar_url: string | null;
  status: AuthorStatus;
  created_at: string;
  updated_at: string;
}

export interface AdminAuthorItem extends Author {
  articles_count: number;
}

export interface PublicAuthor {
  author_id: string;
  name: string;
  slug: string;
  bio: string | null;
  avatar_url: string | null;
  is_active: boolean;
}

export type ArticleStatus = "draft" | "published";

export interface Article {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  category: string;
  reading_time_minutes: number;
  author_id: string | null;
  status: ArticleStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicArticle extends Article {
  author: PublicAuthor | null;
}

export interface AdminArticle extends Article {
  author: Author | null;
}

export interface PaginatedResponse<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  errors?: Record<string, string[]>;
}
