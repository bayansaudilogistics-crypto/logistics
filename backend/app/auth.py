import datetime as dt
import hashlib
import secrets

SESSION_COOKIE_NAME = "tracker_session"
SESSION_LIFETIME = dt.timedelta(hours=12)


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_session_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)
