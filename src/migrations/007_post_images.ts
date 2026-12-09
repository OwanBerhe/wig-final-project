import { Kysely, sql } from 'kysely'

// One optional photo per post (the post body is its caption). The image
// lives in the `upload` table like avatars do.
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('post')
    .addColumn('image_upload_id', 'integer', (col) =>
      col.references('upload.upload_id').onDelete('set null')
    )
    .execute()

  // An upload belongs to at most one post. Also serves as the lookup index
  // for the orphaned-upload sweep.
  await sql`
    create unique index post_image_upload_id_idx
      on post (image_upload_id) where image_upload_id is not null
  `.execute(db)

  // The orphan sweep filters uploads by age
  await db.schema.createIndex('upload_created_at_idx').on('upload').column('created_at').execute()
  // ...and checks artist_track.upload_id
  await db.schema.createIndex('artist_track_upload_id_idx').on('artist_track').column('upload_id').execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropIndex('artist_track_upload_id_idx').execute()
  await db.schema.dropIndex('upload_created_at_idx').execute()
  await sql`drop index post_image_upload_id_idx`.execute(db)
  await db.schema.alterTable('post').dropColumn('image_upload_id').execute()
}
