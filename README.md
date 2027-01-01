# Snippet Vault

A full-stack web app for saving, searching and sharing code snippets. Users create accounts, keep snippets private or make them public, and search with a **typo-tolerant fuzzy search built from scratch**, so typing `quiksort` still finds `Quicksort`.

**Live demo:** https://snippetvault-beta.vercel.app
**API:** https://snippetvault-80sk.onrender.com (database would be down due to free tier on render)

> The API runs on a free tier and sleeps when idle, so the first request after a quiet period can take 30+ seconds to wake up.

## Features

- **Accounts:** register and log in with hashed passwords and JWT authentication
- **Private or public snippets:** every snippet is private by default; flip the switch to share it
- **Two tabs:** _My snippets_ and _Public_ (everyone's shared snippets, with the author's name)
- **Two search modes:**
  - **Exact**: case-insensitive substring search done by PostgreSQL (`ILIKE`)
  - **Fuzzy**: my own approximate-matching algorithm that tolerates typos and ranks results by closeness
- **Full CRUD:** create, edit and delete your own snippets
- **Code-friendly:** indentation and line breaks are preserved, and Tab inserts spaces in the editor
- **Polished UI using AI:** squash toggle, hold-to-confirm delete, sliding tab pill, skeleton loading, progress buttons, expanding search bar, automatic dark mode, and reduced-motion support

## Tech stack

| Layer    | Technology                                   |
| -------- | -------------------------------------------- |
| Frontend | React, TypeScript, Vite                      |
| Backend  | Python, Flask, Flask-CORS, Gunicorn          |
| Database | PostgreSQL (psycopg2, raw SQL)               |
| Auth     | JWT (PyJWT), Werkzeug password hashing       |
| Tests    | pytest                                       |
| Hosting  | Vercel (frontend), Render (API and database) |

## How the fuzzy search works

Normal edit distance compares two whole strings. Here the query is compared against **every substring** of the snippet, and the smallest number of edits (insertions, deletions, substitutions) wins. This is Sellers' approximate substring matching, a variation of the edit-distance dynamic programming table:

1. Build a table with one row per query character.
2. Set the first row to all zeros, so a match is allowed to **start anywhere** in the text for free.
3. Walk through the text one character at a time, updating the table.
4. Track the best score in the last row, so a match can also **end anywhere**.
5. If the best score is within `max_edits` (default 1), the snippet matches, and results are sorted by score (0 = exact).

It runs in O(m × n) time for a query of length m and text of length n. The code is isolated in [`backend/search/fuzzy_match.py`](backend/search/fuzzy_match.py) with no Flask or database imports, and is covered by unit tests.

## Architecture

```
Browser ──▶ React app (Vercel) ──HTTP/JSON──▶ Flask API (Render) ──SQL──▶ PostgreSQL (Render)
```

## API

| Method | Route | Login | Description |
| POST | `/register` | no | Create an account, returns a token |
| POST | `/login` | no | Log in, returns a token |
| GET | `/me` | yes | Current user's id |
| GET | `/snippets` | yes | List my snippets |
| POST | `/snippets` | yes | Create a snippet |
| GET | `/snippets/public` | no | List all public snippets |
| GET | `/snippets/search?q=&mode=&scope=` | for `mine` | Search. `mode` = `exact` or `fuzzy`; `scope` = `mine` or `public` |
| GET | `/snippets/<id>` | partly | Read one (must be public or yours) |
| PUT | `/snippets/<id>` | yes | Edit (owner only) |
| DELETE | `/snippets/<id>` | yes | Delete (owner only) |

Authenticated requests send `Authorization: Bearer <token>`.

## Security notes

- Passwords are stored only as salted hashes.
- Tokens are signed with `SECRET_KEY` and expire after 7 days; verification pins the algorithm (`HS256`).
- Ownership is enforced in SQL (`WHERE id = %s AND user_id = %s`), with the user id taken from the verified token, never from the request body.
- Someone else's private snippet returns `404`, so its existence isn't revealed.
- Search decides which rows the caller may see _before_ matching, so private snippets can't leak through search.
- All queries use parameter placeholders (no SQL built from user input).
- CORS is restricted to the configured frontend origin.

## Running locally

**Prerequisites:** Python 3.12+, Node 20+, and Docker (for PostgreSQL).

### 1. Database

```bash
docker compose up -d
```

Create the tables (PowerShell):

```powershell
Get-Content backend\schema.sql | docker compose exec -T db psql -U vault -d snippetvault
```

macOS / Linux:

```bash
docker compose exec -T db psql -U vault -d snippetvault < backend/schema.sql
```

### 2. Backend

```bash
cd backend
python -m venv .venv
# Windows PowerShell:  .venv\Scripts\Activate.ps1
# macOS / Linux:       source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # then edit the values (see below)
python app.py               # API on http://localhost:3001
```

Generate a secret key for `.env`:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

### 3. Frontend

```bash
cd frontend
npm install
npm run dev                 # app on http://localhost:5173
```

### 4. Tests

```bash
cd backend
python -m pytest
```

## Configuration

**`backend/.env`**

| Variable          | Purpose                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------- |
| `DATABASE_URL`    | PostgreSQL connection string, e.g. `postgresql://vault:vault@localhost:5432/snippetvault` |
| `SECRET_KEY`      | Signs login tokens. Use a long random value and never commit it                           |
| `FRONTEND_ORIGIN` | The one website allowed by CORS (defaults to `http://localhost:5173`)                     |

**Frontend environment**

| Variable       | Purpose                                                                       |
| -------------- | ----------------------------------------------------------------------------- |
| `VITE_API_URL` | Where the API lives (defaults to `http://localhost:3001`). Read at build time |

## Project structure

```
snippetvault/
├── backend/
│   ├── app.py               # routes: accounts, snippets, search
│   ├── auth.py              # token creation and @login_required
│   ├── db.py                # database connection
│   ├── schema.sql           # table definitions
│   ├── requirements.txt
│   └── search/
│       ├── fuzzy_match.py   # the fuzzy-search algorithm
│       └── test_fuzzy_match.py
├── frontend/
│   └── src/
│       ├── App.tsx          # main screen
│       ├── AuthForm.tsx     # login / register
│       └── components/      # Toggle, HoldButton, Segmented, ProgressButton, SkeletonCard
├── docker-compose.yml       # local PostgreSQL
└── README.md
```

## Deployment

- **Database:** Render PostgreSQL. Run `backend/schema.sql` against it once.
- **API:** Render web service. Root directory `backend`, build `pip install -r requirements.txt`, start `gunicorn app:app`. Environment: `DATABASE_URL`, `SECRET_KEY`, `FRONTEND_ORIGIN`, `PYTHON_VERSION`.
- **Frontend:** Vercel. Root directory `frontend`, environment `VITE_API_URL` set to the API address.

Pushing to `main` redeploys both.

## Known limitations and next steps

- Fuzzy search loads every candidate snippet into Python, which is fine for a personal-scale app but would need a real index (for example Postgres trigram search) at larger scale.
- Benchmark exact vs fuzzy search on a large generated dataset.
- Database connections are opened per query; a connection pool would be more efficient.
- Login tokens are kept in `localStorage` and can't be revoked before they expire.
- Add rate limiting on login and a password reset flow.
- Add API tests alongside the existing algorithm tests.
- Likes on public snippets.

## License

MIT (add a `LICENSE` file if you want to publish this as open source).
