import { Kysely, sql } from 'kysely'

// Bookings: an artist asks to play at a venue, or a venue invites an artist.
// The other side accepts or declines; once accepted the venue creates the
// concert, which is linked back through booking.concert_id.
export async function up(db: Kysely<any>): Promise<void> {
  // Status was free text until now; keep any old rows valid before adding the check
  await sql`
    update booking set status = 'pending'
    where status not in ('pending', 'accepted', 'declined', 'cancelled')
  `.execute(db)

  await db.schema
    .alterTable('booking')
    .addColumn('initiated_by', 'varchar(10)', (col) => col.notNull().defaultTo('artist'))
    .addColumn('proposed_date', 'timestamp')
    .addColumn('message', 'text')
    .addColumn('updated_at', 'timestamp', (col) => col.notNull().defaultTo(sql`now()`))
    .execute()

  await sql`
    alter table booking
      add constraint booking_status_check
        check (status in ('pending', 'accepted', 'declined', 'cancelled')),
      add constraint booking_initiated_by_check
        check (initiated_by in ('artist', 'venue')),
      add constraint booking_message_length_check
        check (message is null or length(message) <= 1000)
  `.execute(db)

  // Only one open request between the same venue and artist at a time
  await sql`
    create unique index booking_one_pending_idx
      on booking (venue_id, artist_id) where status = 'pending'
  `.execute(db)
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop index booking_one_pending_idx`.execute(db)
  await sql`
    alter table booking
      drop constraint booking_message_length_check,
      drop constraint booking_initiated_by_check,
      drop constraint booking_status_check
  `.execute(db)
  await db.schema
    .alterTable('booking')
    .dropColumn('updated_at')
    .dropColumn('message')
    .dropColumn('proposed_date')
    .dropColumn('initiated_by')
    .execute()
}
