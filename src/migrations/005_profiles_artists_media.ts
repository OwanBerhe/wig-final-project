import { Kysely, sql } from 'kysely'

// Profiles (avatar, banner, bio, history toggle), richer artist profiles
// (genre, solo/band, links, audio clips) and an `upload` table that stores
// images and audio in Postgres. Files live in the database so they survive
// redeploys on hosts with a temporary disk, such as Render's free plan.
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('upload')
    .addColumn('upload_id', 'serial', (col) => col.primaryKey())
    .addColumn('owner_id', 'integer', (col) =>
      col.notNull().references('users.user_id').onDelete('cascade')
    )
    .addColumn('kind', 'varchar(10)', (col) => col.notNull())
    .addColumn('mime_type', 'varchar(50)', (col) => col.notNull())
    .addColumn('size_bytes', 'integer', (col) => col.notNull())
    .addColumn('data', 'bytea', (col) => col.notNull())
    .addColumn('created_at', 'timestamp', (col) => col.notNull().defaultTo(sql`now()`))
    .addCheckConstraint('upload_kind_check', sql`kind in ('image', 'audio')`)
    .execute()
  await db.schema.createIndex('upload_owner_id_idx').on('upload').column('owner_id').execute()

  await db.schema
    .alterTable('users')
    .addColumn('bio', 'text')
    .addColumn('avatar_upload_id', 'integer', (col) =>
      col.references('upload.upload_id').onDelete('set null')
    )
    .addColumn('banner_upload_id', 'integer', (col) =>
      col.references('upload.upload_id').onDelete('set null')
    )
    .addColumn('show_history', 'boolean', (col) => col.notNull().defaultTo(true))
    .execute()

  await db.schema
    .alterTable('artist')
    .addColumn('genre', 'varchar(60)')
    .addColumn('act_type', 'varchar(10)')
    .execute()
  await sql`
    alter table artist
      add constraint artist_act_type_check check (act_type is null or act_type in ('solo', 'band'))
  `.execute(db)

  // Rebuild artist search column so searching by genre works too
  await sql`drop index artist_search_vector_idx`.execute(db)
  await db.schema.alterTable('artist').dropColumn('search_vector').execute()
  await sql`
    alter table artist
      add column search_vector tsvector
      generated always as (
        setweight(to_tsvector('simple', coalesce(name, '')), 'A') ||
        setweight(to_tsvector('simple', coalesce(genre, '')), 'B') ||
        setweight(to_tsvector('simple', coalesce(bio, '')), 'C')
      ) stored
  `.execute(db)
  await sql`create index artist_search_vector_idx on artist using gin (search_vector)`.execute(db)

  await db.schema
    .createTable('artist_link')
    .addColumn('link_id', 'serial', (col) => col.primaryKey())
    .addColumn('artist_id', 'integer', (col) =>
      col.notNull().references('artist.artist_id').onDelete('cascade')
    )
    .addColumn('platform', 'varchar(20)', (col) => col.notNull())
    .addColumn('url', 'varchar(500)', (col) => col.notNull())
    .addColumn('position', 'integer', (col) => col.notNull().defaultTo(0))
    .execute()
  await db.schema.createIndex('artist_link_artist_id_idx').on('artist_link').column('artist_id').execute()

  await db.schema
    .createTable('artist_track')
    .addColumn('track_id', 'serial', (col) => col.primaryKey())
    .addColumn('artist_id', 'integer', (col) =>
      col.notNull().references('artist.artist_id').onDelete('cascade')
    )
    .addColumn('upload_id', 'integer', (col) =>
      col.notNull().references('upload.upload_id').onDelete('cascade')
    )
    .addColumn('title', 'varchar(100)', (col) => col.notNull())
    .addColumn('created_at', 'timestamp', (col) => col.notNull().defaultTo(sql`now()`))
    .execute()
  await db.schema.createIndex('artist_track_artist_id_idx').on('artist_track').column('artist_id').execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('artist_track').execute()
  await db.schema.dropTable('artist_link').execute()

  await sql`drop index artist_search_vector_idx`.execute(db)
  await db.schema.alterTable('artist').dropColumn('search_vector').execute()
  await sql`
    alter table artist
      add column search_vector tsvector
      generated always as (
        setweight(to_tsvector('simple', coalesce(name, '')), 'A') ||
        setweight(to_tsvector('simple', coalesce(bio, '')), 'C')
      ) stored
  `.execute(db)
  await sql`create index artist_search_vector_idx on artist using gin (search_vector)`.execute(db)
  await sql`alter table artist drop constraint artist_act_type_check`.execute(db)
  await db.schema.alterTable('artist').dropColumn('act_type').dropColumn('genre').execute()

  await db.schema
    .alterTable('users')
    .dropColumn('show_history')
    .dropColumn('banner_upload_id')
    .dropColumn('avatar_upload_id')
    .dropColumn('bio')
    .execute()

  await db.schema.dropTable('upload').execute()
}
