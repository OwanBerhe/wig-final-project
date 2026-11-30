# ERD (updated for Sprint 3)

This ERD matches the database as it actually is after migrations `001` to `004`. It replaces the original Sprint 3 ERD. Compared with the original schema (migration `001`), it adds:

- `users.password_hash` (003)
- `created_at` on `post`, `comment`, `ticket` and `booking` (002)
- `venue.latitude` and `venue.longitude` (002)
- `search_vector` on `concert`, `venue` and `artist` (004). These are generated columns used by full-text search.

Sprint 3's chat and social features use these existing tables and need no schema changes:

| Feature | Tables |
| --- | --- |
| Private and group messages | `conversation`, `conversation_member`, `private_message` |
| Concert live chat | `live_chat_message` |
| Ratings | `rating` |
| Tickets | `ticket` |
| Posts and comments | `post`, `comment` |

```mermaid
erDiagram
    users {
        serial user_id PK
        varchar role "concert_goer | artist | venue_owner"
        varchar email UK
        varchar username UK
        varchar password_hash
        varchar location "nullable"
    }
    artist {
        serial artist_id PK
        int user_id FK,UK
        varchar name
        text bio "nullable"
        tsvector search_vector "generated"
    }
    venue {
        serial venue_id PK
        int owner_id FK
        varchar name
        varchar address
        varchar city
        boolean open_to_talent "default false"
        numeric latitude "nullable"
        numeric longitude "nullable"
        tsvector search_vector "generated"
    }
    concert {
        serial concert_id PK
        int venue_id FK
        varchar title
        timestamp date
        numeric ticket_price "default 0"
        tsvector search_vector "generated"
    }
    concert_artist {
        int concert_id PK,FK
        int artist_id PK,FK
    }
    booking {
        serial booking_id PK
        int venue_id FK
        int artist_id FK
        int concert_id FK "nullable"
        varchar status "default pending"
        varchar pay_terms "nullable"
        timestamp created_at
    }
    ticket {
        serial ticket_id PK
        int concert_id FK "unique with user_id"
        int user_id FK
        timestamp created_at
    }
    wig_status {
        int user_id PK,FK
        int concert_id PK,FK
        varchar status "going | not_going | maybe"
    }
    rating {
        serial rating_id PK
        int user_id FK "unique with concert_id"
        int concert_id FK
        int stars "0-5"
    }
    post {
        serial post_id PK
        int author_id FK
        int concert_id FK
        text body
        timestamp created_at
    }
    comment {
        serial comment_id PK
        int post_id FK
        int user_id FK
        int parent_comment_id FK "nullable, reply to"
        text body
        timestamp created_at
    }
    post_reaction {
        int user_id PK,FK
        int post_id PK,FK
        varchar type "like | dislike"
    }
    media {
        serial media_id PK
        int uploader_id FK
        int concert_id FK "nullable"
        int venue_id FK "nullable"
        varchar type "photo | video"
        text url
    }
    live_chat_message {
        serial message_id PK
        int concert_id FK
        int user_id FK
        text body
        timestamp sent_at
    }
    conversation {
        serial conversation_id PK
        boolean is_group "default false"
        varchar name "nullable"
    }
    conversation_member {
        int conversation_id PK,FK
        int user_id PK,FK
    }
    private_message {
        serial message_id PK
        int conversation_id FK
        int sender_id FK
        text body
        timestamp sent_at
    }

    users ||--o| artist : "has profile"
    users ||--o{ venue : owns
    venue ||--o{ concert : hosts
    concert ||--o{ concert_artist : features
    artist ||--o{ concert_artist : "plays in"
    venue ||--o{ booking : requests
    artist ||--o{ booking : receives
    concert |o--o{ booking : "results in"
    concert ||--o{ ticket : sells
    users ||--o{ ticket : holds
    users ||--o{ wig_status : sets
    concert ||--o{ wig_status : has
    users ||--o{ rating : gives
    concert ||--o{ rating : receives
    users ||--o{ post : writes
    concert ||--o{ post : "is about"
    post ||--o{ comment : has
    users ||--o{ comment : writes
    comment |o--o{ comment : "replied to by"
    users ||--o{ post_reaction : reacts
    post ||--o{ post_reaction : receives
    users ||--o{ media : uploads
    concert |o--o{ media : shows
    venue |o--o{ media : shows
    concert ||--o{ live_chat_message : has
    users ||--o{ live_chat_message : sends
    conversation ||--o{ conversation_member : has
    users ||--o{ conversation_member : "member of"
    conversation ||--o{ private_message : contains
    users ||--o{ private_message : sends
```

## Constraints worth knowing

- All foreign keys cascade on delete except `booking.concert_id`, which is set to null.
- Each user can have only one ticket per concert, one rating per concert, one `wig_status` per concert and one reaction per post.
- `media` must point at a concert, a venue or both.
- `rating.stars` allows 0–5 in the database. The API only accepts 1–5.
