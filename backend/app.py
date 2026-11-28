import os

from flask import Flask, g, jsonify, request
from flask_cors import CORS
from psycopg2 import errors
from werkzeug.security import check_password_hash, generate_password_hash

from auth import current_user_id, login_required, make_token
from db import get_conn
from search.fuzzy_match import fuzzy_match

app = Flask(__name__)
CORS(app, origins=[os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")])

# Every snippet query joins the users table so each result carries its owner's username
SELECT_SNIPPETS = (
    "SELECT s.*, u.username FROM snippets s JOIN users u ON u.id = s.user_id"
)


def query_db(sql, params=(), fetch="all"):
    # fetch: "all", "one", or None (for statements that return nothing)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            if fetch == "all":
                return cur.fetchall()
            if fetch == "one":
                return cur.fetchone()
    
@app.get("/") #placeholder route for testing
def home():
    return jsonify(status="ok", name="Snippet Vault API")

#accounts

@app.post("/register")
def register():
    data = request.get_json() or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    if len(username) < 3 or len(password) < 8:
        return jsonify(error="username needs 3+ characters and password 8+"), 400
    try:
        row = query_db(
            "INSERT INTO users (username, password_hash) VALUES (%s, %s) RETURNING id",
            (username, generate_password_hash(password)),  # store the hash not the password
            fetch="one",
        )
    except errors.UniqueViolation:
        return jsonify(error="username already taken"), 409
    return jsonify(token=make_token(row["id"]), username=username), 201


@app.post("/login")
def login():
    data = request.get_json() or {}
    username = (data.get("username") or "").strip()
    row = query_db(
        "SELECT id, password_hash FROM users WHERE username = %s",
        (username,),
        fetch="one",
    )
    # same message whether the username or the password was wrong, so attackers learn nothing
    if not row or not check_password_hash(row["password_hash"], data.get("password") or ""):
        return jsonify(error="wrong username or password"), 401
    return jsonify(token=make_token(row["id"]), username=username)


@app.get("/me")
@login_required
def me():
    return jsonify(user_id=g.user_id)


#snippets
@app.post("/snippets")
@login_required
def create_snippet():
    data = request.get_json()
    if not data or not data.get("title") or not data.get("content"):
        return jsonify(error="title and content are required"), 400
    row = query_db(
        "INSERT INTO snippets (user_id, title, content, source, is_public) "
        "VALUES (%s, %s, %s, %s, %s) RETURNING *",
        (
            g.user_id,  # the owner comes from the token not from the request body
            data["title"],
            data["content"],
            data.get("source"),
            bool(data.get("is_public", False)),
        ),
        fetch="one",
    )
    return jsonify(row), 201


@app.get("/snippets")
@login_required
def list_my_snippets():
    rows = query_db(
        SELECT_SNIPPETS + " WHERE s.user_id = %s ORDER BY s.created_at DESC",
        (g.user_id,),
    )
    return jsonify(rows)


@app.get("/snippets/public")
def list_public_snippets():
    rows = query_db(
        SELECT_SNIPPETS + " WHERE s.is_public = TRUE ORDER BY s.created_at DESC"
    )
    return jsonify(rows)


@app.get("/snippets/search")
def search_snippets():
    q = request.args.get("q", "").strip()
    mode = request.args.get("mode", "fuzzy")      # "exact" or "fuzzy"
    scope = request.args.get("scope", "mine")     # "mine" or "public"
    max_edits = int(request.args.get("max_edits", 1))

    # Decide which snippets are allowed to be searched BEFORE searching
    if scope == "public":
        where, params = "s.is_public = TRUE", ()
    else:
        user_id = current_user_id()
        if user_id is None:
            return jsonify(error="login required"), 401
        where, params = "s.user_id = %s", (user_id,)

    if not q:
        return jsonify([])

    if mode == "exact":
        rows = query_db(
            SELECT_SNIPPETS
            + f" WHERE {where} AND (s.title ILIKE %s OR s.content ILIKE %s)",
            params + (f"%{q}%", f"%{q}%"),
        )
        return jsonify(rows)

    results = []
    for row in query_db(SELECT_SNIPPETS + f" WHERE {where}", params):
        scores = [
            s
            for s in (
                fuzzy_match(q, row["title"], max_edits),
                fuzzy_match(q, row["content"], max_edits),
            )
            if s is not None
        ]
        if scores:
            results.append({**row, "score": min(scores)})
    results.sort(key=lambda r: r["score"])
    return jsonify(results)


@app.get("/snippets/<int:snippet_id>")
def get_snippet(snippet_id):
    row = query_db(
        SELECT_SNIPPETS + " WHERE s.id = %s", (snippet_id,), fetch="one"
    )
    # visible if it's public or it's yours; otherwise pretend it doesn't exist
    if row and (row["is_public"] or row["user_id"] == current_user_id()):
        return jsonify(row), 200
    return jsonify(error="not found"), 404


@app.put("/snippets/<int:snippet_id>")
@login_required
def update_snippet(snippet_id):
    data = request.get_json()
    if not data or not data.get("title") or not data.get("content"):
        return jsonify(error="title and content are required"), 400
    row = query_db(
        "UPDATE snippets SET title = %s, content = %s, source = %s, is_public = %s "
        "WHERE id = %s AND user_id = %s RETURNING *",   #user_id: only the owner can edit
        (
            data["title"],
            data["content"],
            data.get("source"),
            bool(data.get("is_public", False)),
            snippet_id,
            g.user_id,
        ),
        fetch="one",
    )
    return (jsonify(row), 200) if row else (jsonify(error="not found"), 404)


@app.delete("/snippets/<int:snippet_id>")
@login_required
def delete_snippet(snippet_id):
    row = query_db(
        "DELETE FROM snippets WHERE id = %s AND user_id = %s RETURNING id",
        (snippet_id, g.user_id),                        #only the owner can delete
        fetch="one",
    )
    return ("", 204) if row else (jsonify(error="not found"), 404)


if __name__ == "__main__":
    app.run(port=3001, debug=True)