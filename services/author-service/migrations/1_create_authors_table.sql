-- Up Migration
CREATE TABLE authors (
  id uuid PRIMARY KEY,
  name varchar(120) NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  slug varchar(120) NOT NULL CHECK (
    char_length(slug) BETWEEN 2 AND 120
    AND slug = lower(slug)
    AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  ),
  bio varchar(1000),
  avatar_url varchar(500) CHECK (avatar_url IS NULL OR avatar_url LIKE 'https://%'),
  status varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX authors_slug_unique ON authors (slug);
CREATE INDEX authors_name_order ON authors (name, id);

-- Down Migration
DROP TABLE authors;
