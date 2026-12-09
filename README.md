# Wig Final Project

A concert discovery app: browse concerts, venues and artists, search by text and
location, buy tickets, rate shows, and chat (private messages and live concert chat).

**Stack:** Node, TypeScript, Express, PostgreSQL (Kysely), WebSockets (`ws`), React + Vite.

## Run locally

1. `npm install`
2. Copy `.env.example` to `.env` and fill in `DATABASE_URL` and `JWT_SECRET`.
3. `sudo service postgresql start` (WSL), then `npm run migrate`
4. Backend: `npm run dev` (http://localhost:3000)
5. Frontend (second terminal): `cd frontend && npm install && npm run dev`

## Deploy on Render

The Express server also serves the built React app, so one Render web service plus
one Render Postgres database is enough. `render.yaml` describes both.

- Build command: `npm install && npm run build`
- Start command: `npm run migrate && npm start`
- Environment variables: `DATABASE_URL` (Render database internal URL), `JWT_SECRET`
  (any long random string), `NODE_VERSION=22`

## Scripts

| Command | What it does |
| --- | --- |
| `npm run migrate` | Run pending migrations |
| `npm run migrate:down` | Undo the latest migration |
| `npm run dev` | Backend with auto-reload |
| `npm run build` | Build the frontend into `frontend/dist` |
| `npm start` | Start the server (used in production) |

## Docs

- ERD: `docs/ERD.md`
- UI mockup: `docs/was-it-good-webpage.pdf`
