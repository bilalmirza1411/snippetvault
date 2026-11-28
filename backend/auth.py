import os
import datetime
from functools import wraps

import jwt
from dotenv import load_dotenv
from flask import g, jsonify, request

load_dotenv()
SECRET = os.environ["SECRET_KEY"]


def make_token(user_id):
    # "sub" (subject) = who this token is for; "exp" = when it stops working
    payload = {
        "sub": str(user_id),
        "exp": datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=7),
    }
    return jwt.encode(payload, SECRET, algorithm="HS256")


def current_user_id():
    """Return the logged-in user's id from the token, or None if there isn't a valid one."""
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        return None
    try:
        payload = jwt.decode(header[7:], SECRET, algorithms=["HS256"])
    except jwt.InvalidTokenError:
        return None
    return int(payload["sub"])


def login_required(f):
    """Put @login_required under a route to make it need a valid token.
    Inside the route, g.user_id is the logged-in user's id."""
    @wraps(f)
    def wrapper(*args, **kwargs):
        user_id = current_user_id()
        if user_id is None:
            return jsonify(error="login required"), 401
        g.user_id = user_id
        return f(*args, **kwargs)

    return wrapper