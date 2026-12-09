import { Kysely, sql } from 'kysely'

// - users.username_changed_at: handles can be changed once every 15 days
// - venue_follow / artist_follow: people follow venues and artists (not other
//   users); the discovery page shows content from who you follow
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('users').addColumn('username_changed_at', 'timestamp').execute()

  await db.schema
    .createTable('venue_follow')
    .addColumn('user_id', 'integer', (col) => col.notNull().references('users.user_id').onDelete('cascade'))
    .addColumn('venue_id', 'integer', (col) => col.notNull().references('venue.venue_id').onDelete('cascade'))
    .addColumn('created_at', 'timestamp', (col) => col.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint('venue_follow_pk', ['user_id', 'venue_id'])
    .execute()
  await db.schema.createIndex('venue_follow_venue_id_idx').on('venue_follow').column('venue_id').execute()

  await db.schema
    .createTable('artist_follow')
    .addColumn('user_id', 'integer', (col) => col.notNull().references('users.user_id').onDelete('cascade'))
    .addColumn('artist_id', 'integer', (col) => col.notNull().references('artist.artist_id').onDelete('cascade'))
    .addColumn('created_at', 'timestamp', (col) => col.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint('artist_follow_pk', ['user_id', 'artist_id'])
    .execute()
  await db.schema.createIndex('artist_follow_artist_id_idx').on('artist_follow').column('artist_id').execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('artist_follow').execute()
  await db.schema.dropTable('venue_follow').execute()
  await db.schema.alterTable('users').dropColumn('username_changed_at').execute()
}
