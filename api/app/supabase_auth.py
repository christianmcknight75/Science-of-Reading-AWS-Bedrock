"""Verify showcase bearer tokens with the configured Supabase Auth project."""

import hashlib
import json
from typing import Any
from urllib.error import HTTPError
from urllib.request import Request
from uuid import UUID

import jwt
from fastapi import HTTPException

from .config import Settings
from .showcase_http import open_request


def verify_user(token: str, settings: Settings) -> dict[str, Any]:
    if len(token) > 8192 or token.count(".") != 2:
        raise HTTPException(401, "Please sign in again.")
    request = Request(  # noqa: S310 (Settings validates the fixed HTTPS project origin)
        f"{settings.supabase_url}/auth/v1/user",
        headers={"apikey": settings.supabase_publishable_key, "Authorization": f"Bearer {token}"},
    )
    try:
        with open_request(request, timeout=5) as response:
            user = json.load(response)
    except HTTPError as exc:
        if exc.code in {400, 401, 403, 404}:
            raise HTTPException(401, "Please sign in again.") from None
        raise HTTPException(503, "Sign-in is temporarily unavailable.") from None
    except (OSError, ValueError):
        raise HTTPException(503, "Sign-in is temporarily unavailable.") from None

    # Supabase has already verified this exact token. Read its expiry for local revocation.
    try:
        claims = jwt.decode(token, options={"verify_signature": False})
        subject = str(UUID(user["id"]))
        email = user["email"].strip().lower()
        expiry = int(claims["exp"])
        if (
            claims.get("iss") != f"{settings.supabase_url}/auth/v1"
            or claims.get("aud") != "authenticated"
            or claims.get("role") != "authenticated"
            or claims.get("sub") != subject
            or user.get("is_anonymous")
            or not user.get("email_confirmed_at")
            or not email
        ):
            raise ValueError("unconfirmed or invalid identity")
    except (jwt.PyJWTError, ValueError, KeyError, TypeError, AttributeError):
        raise HTTPException(401, "Please sign in with a verified email.") from None
    return {
        "sub": subject,
        "showcase_email": email,
        "jti": hashlib.sha256(token.encode()).hexdigest(),
        "exp": expiry,
    }
