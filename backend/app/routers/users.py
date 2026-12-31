from __future__ import annotations

import json
import hashlib
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import SESSION_COOKIE_NAME, SESSION_LIFETIME, hash_session_token, new_session_token, utc_now
from app.database import get_session
from app.models import AppUser, Role, UserSession

router = APIRouter(prefix="/api", tags=["users & roles"])

PERMISSION_GROUPS = [
    {"key": "sea_internal", "module": "sea_tracker", "title": "INTERNAL", "permissions": ["view", "create", "edit", "export"]},
    {"key": "sea_shipment_info", "module": "sea_tracker", "title": "SHIPMENT INFO", "permissions": ["view", "create", "edit", "export"]},
    {"key": "sea_customs", "module": "sea_tracker", "title": "CUSTOMS", "permissions": ["view", "create", "edit", "approve"]},
    {"key": "sea_shipping_line", "module": "sea_tracker", "title": "SHIPPING LINE", "permissions": ["view", "create", "edit", "approve"]},
    {"key": "sea_transportation", "module": "sea_tracker", "title": "TRANSPORTATION", "permissions": ["view", "create", "edit", "export"]},
    {"key": "sea_waybill_notes", "module": "sea_tracker", "title": "WAYBILL & NOTES", "permissions": ["view", "create", "edit", "delete"]},
    {"key": "sea_alert", "module": "sea_tracker", "title": "ALERT", "permissions": ["view", "manage", "acknowledge", "export"]},
    {"key": "air_internal", "module": "air_tracker", "title": "INTERNAL", "permissions": ["view", "create", "edit", "export"]},
    {"key": "air_shipment_info", "module": "air_tracker", "title": "SHIPMENT INFO", "permissions": ["view", "create", "edit", "export"]},
    {"key": "air_customs", "module": "air_tracker", "title": "CUSTOMS", "permissions": ["view", "create", "edit", "approve"]},
    {"key": "air_transportation", "module": "air_tracker", "title": "TRANSPORTATION", "permissions": ["view", "create", "edit", "export"]},
    {"key": "air_waybill_notes", "module": "air_tracker", "title": "WAYBILL & NOTES", "permissions": ["view", "create", "edit", "delete"]},
    {"key": "air_alert", "module": "air_tracker", "title": "ALERT", "permissions": ["view", "manage", "acknowledge", "export"]},
    {"key": "action_board", "module": "action_board", "title": "ACTIONS", "permissions": ["view", "manage", "acknowledge", "export"]},
    {"key": "dashboard", "module": "dashboard", "title": "DASHBOARD", "permissions": ["view", "export"]},
    {"key": "lists", "module": "lists", "title": "LISTS & MASTER DATA", "permissions": ["view", "create", "edit", "delete"]},
    {"key": "sea_closed", "module": "closed_jobs", "title": "SEA TRACKER · CLOSED", "permissions": ["view", "edit", "restore", "export"]},
    {"key": "air_closed", "module": "closed_jobs", "title": "AIR TRACKER · CLOSED", "permissions": ["view", "edit", "restore", "export"]},
    {"key": "user_management", "module": "user_management", "title": "USER MANAGEMENT", "permissions": ["view", "create", "edit", "delete", "manage_roles"]},
]

DEFAULT_ROLES = [
    ("Administrator", "Full access to all users, roles and shipment operations", True),
    ("Operations Manager", "Manage clearance operations and team assignments", False),
    ("Customs Officer", "Process customs and Bayan information", False),
    ("Viewer", "Read-only access to shipment information", False),
]


def full_permissions() -> dict[str, list[str]]:
    return {group["key"]: list(group["permissions"]) for group in PERMISSION_GROUPS}


def empty_permissions() -> dict[str, list[str]]:
    return {group["key"]: [] for group in PERMISSION_GROUPS}


def viewer_permissions() -> dict[str, list[str]]:
    return {group["key"]: ["view"] for group in PERMISSION_GROUPS}


async def ensure_default_roles(session: AsyncSession) -> None:
    existing = set((await session.execute(select(Role.name))).scalars().all())
    if not existing:
        for name, description, system in DEFAULT_ROLES:
            permissions = full_permissions() if name == "Administrator" else viewer_permissions() if name == "Viewer" else empty_permissions()
            session.add(Role(name=name, description=description, permissions=json.dumps(permissions), is_system=system))
        await session.commit()

    legacy_map = {
        "internal": ("sea_internal", "air_internal"),
        "shipment_info": ("sea_shipment_info", "air_shipment_info"),
        "customs": ("sea_customs", "air_customs"),
        "shipping_line": ("sea_shipping_line",),
        "transportation": ("sea_transportation", "air_transportation"),
        "waybill_notes": ("sea_waybill_notes", "air_waybill_notes"),
        "alert": ("sea_alert", "air_alert", "action_board"),
    }
    changed = False
    roles = (await session.execute(select(Role))).scalars().all()
    for role in roles:
        try:
            permissions = json.loads(role.permissions or "{}")
        except json.JSONDecodeError:
            permissions = {}
        migrated = dict(permissions)
        for old_key, new_keys in legacy_map.items():
            if old_key in permissions:
                for new_key in new_keys:
                    migrated.setdefault(new_key, permissions[old_key])
                migrated.pop(old_key, None)
        if role.name == "Administrator":
            migrated = full_permissions()
        elif role.name == "Viewer":
            migrated = viewer_permissions()
        for group in PERMISSION_GROUPS:
            migrated.setdefault(group["key"], [])
        if migrated != permissions:
            role.permissions = json.dumps(migrated)
            changed = True
    if changed:
        await session.commit()


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("ascii"), 120_000).hex()
    return f"pbkdf2_sha256${salt}${digest}"


def verify_password(password: str, stored: str | None) -> bool:
    if not stored or not stored.startswith("pbkdf2_sha256$"):
        return False
    _, salt, expected = stored.split("$", 2)
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("ascii"), 120_000).hex()
    return secrets.compare_digest(actual, expected)


async def ensure_developer(session: AsyncSession) -> None:
    developer = (await session.execute(select(AppUser).where(AppUser.is_developer.is_(True)))).scalars().first()
    if developer is None:
        developer = (await session.execute(select(AppUser).where(AppUser.username == "developer"))).scalars().first()
    administrator = (await session.execute(select(Role).where(Role.name == "Administrator"))).scalars().first()
    if developer is None:
        developer = AppUser(
            full_name="Developer",
            email="developer@pivot.local",
            username="developer",
            password_hash=hash_password("dev@123"),
            role_id=administrator.id if administrator else None,
            active=True,
            is_developer=True,
        )
        session.add(developer)
        await session.commit()
    elif not developer.is_developer or developer.password_hash is None:
        developer.is_developer = True
        if developer.password_hash is None:
            developer.password_hash = hash_password("dev@123")
        await session.commit()


def _is_developer_account(user: AppUser) -> bool:
    return user.is_developer or (user.username or "").casefold() == "developer"


class RoleIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str
    description: str | None = None
    permissions: dict[str, list[str]]

    @field_validator("name")
    @classmethod
    def name_required(cls, v: str) -> str:
        v = (v or "").strip()
        if not v:
            raise ValueError("Role name is required")
        return v


class UserIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: str
    email: str
    username: str | None = None
    password: str | None = None
    role_id: int | None = None
    active: bool = True

    @field_validator("full_name")
    @classmethod
    def name_required(cls, v: str) -> str:
        v = (v or "").strip()
        if not v:
            raise ValueError("Full name is required")
        return v

    @field_validator("email")
    @classmethod
    def email_required(cls, v: str) -> str:
        v = (v or "").strip().lower()
        if "@" not in v:
            raise ValueError("Valid email is required")
        return v

    @field_validator("username")
    @classmethod
    def username_normalize(cls, v: str | None) -> str | None:
        if v is None:
            return None
        v = v.strip().lower()
        return v or None


class UserUpdateIn(UserIn):
    current_password: str | None = None


@router.get("/permissions")
async def permission_definition():
    return {"groups": PERMISSION_GROUPS}


@router.get("/roles")
async def list_roles(session: AsyncSession = Depends(get_session)):
    await ensure_default_roles(session)
    rows = (await session.execute(select(Role).order_by(Role.name))).scalars().all()
    return [{"id": r.id, "name": r.name, "description": r.description,
             "permissions": json.loads(r.permissions or "{}"), "is_system": r.is_system} for r in rows]


@router.post("/roles", status_code=201)
async def create_role(body: RoleIn, session: AsyncSession = Depends(get_session)):
    row = Role(name=body.name, description=body.description, permissions=json.dumps(body.permissions), is_system=False)
    session.add(row)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409, "A role with this name already exists")
    await session.refresh(row)
    return {"id": row.id, "name": row.name, "description": row.description,
            "permissions": json.loads(row.permissions), "is_system": row.is_system}


@router.put("/roles/{role_id}")
async def update_role(role_id: int, body: RoleIn, session: AsyncSession = Depends(get_session)):
    row = await session.get(Role, role_id)
    if not row:
        raise HTTPException(404, "Role not found")
    row.name, row.description, row.permissions = body.name, body.description, json.dumps(body.permissions)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409, "A role with this name already exists")
    await session.refresh(row)
    return {"id": row.id, "name": row.name, "description": row.description,
            "permissions": json.loads(row.permissions), "is_system": row.is_system}


@router.delete("/roles/{role_id}", status_code=204)
async def delete_role(role_id: int, session: AsyncSession = Depends(get_session)):
    row = await session.get(Role, role_id)
    if not row:
        raise HTTPException(404, "Role not found")
    if row.is_system:
        raise HTTPException(400, "System roles cannot be deleted")
    users = (await session.execute(select(AppUser).where(AppUser.role_id == role_id))).scalars().all()
    for user in users:
        user.role_id = None
    await session.delete(row)
    await session.commit()


@router.get("/users")
async def list_users(session: AsyncSession = Depends(get_session)):
    await ensure_default_roles(session)
    await ensure_developer(session)
    rows = (await session.execute(select(AppUser).order_by(AppUser.full_name))).scalars().all()
    roles = {r.id: r.name for r in (await session.execute(select(Role))).scalars().all()}
    return [{"id": u.id, "full_name": u.full_name, "email": u.email, "role_id": u.role_id,
             "role_name": roles.get(u.role_id), "active": u.active,
             "username": u.username, "is_developer": _is_developer_account(u)} for u in rows]


@router.post("/users", status_code=201)
async def create_user(body: UserIn, session: AsyncSession = Depends(get_session)):
    if body.role_id is not None and await session.get(Role, body.role_id) is None:
        raise HTTPException(422, "Role not found")
    data = body.model_dump()
    password = data.pop("password", None)
    data["password_hash"] = hash_password(password) if password else None
    row = AppUser(**data)
    session.add(row)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409, "A user with this email already exists")
    await session.refresh(row)
    role = await session.get(Role, row.role_id) if row.role_id else None
    return {"id": row.id, "full_name": row.full_name, "email": row.email, "role_id": row.role_id,
            "role_name": role.name if role else None, "active": row.active, "username": row.username,
            "is_developer": row.is_developer}


@router.put("/users/{user_id}")
async def update_user(user_id: int, body: UserUpdateIn, session: AsyncSession = Depends(get_session)):
    row = await session.get(AppUser, user_id)
    if not row:
        raise HTTPException(404, "User not found")
    if _is_developer_account(row) and not verify_password(body.current_password or "", row.password_hash):
        raise HTTPException(403, "The current developer password is required to edit this account")
    if body.role_id is not None and await session.get(Role, body.role_id) is None:
        raise HTTPException(422, "Role not found")
    row.full_name, row.email, row.username, row.role_id, row.active = body.full_name, body.email, body.username, body.role_id, body.active
    if body.password:
        row.password_hash = hash_password(body.password)
    if not row.active:
        sessions = (await session.execute(select(UserSession).where(UserSession.user_id == row.id))).scalars().all()
        for user_session in sessions:
            await session.delete(user_session)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409, "A user with this email already exists")
    await session.refresh(row)
    role = await session.get(Role, row.role_id) if row.role_id else None
    return {"id": row.id, "full_name": row.full_name, "email": row.email, "role_id": row.role_id,
            "role_name": role.name if role else None, "active": row.active, "username": row.username,
            "is_developer": row.is_developer}


@router.delete("/users/{user_id}", status_code=204)
async def delete_user(user_id: int, session: AsyncSession = Depends(get_session)):
    row = await session.get(AppUser, user_id)
    if not row:
        raise HTTPException(404, "User not found")
    if _is_developer_account(row):
        raise HTTPException(403, "The developer account cannot be deleted")
    await session.delete(row)
    await session.commit()


class LoginIn(BaseModel):
    username: str
    password: str


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8)


@router.get("/auth/me")
async def current_user(request: Request, session: AsyncSession = Depends(get_session)):
    row = await session.get(AppUser, request.state.user_id)
    if not row:
        raise HTTPException(401, "Invalid session")
    role = await session.get(Role, row.role_id) if row.role_id else None
    return {
        "id": row.id,
        "full_name": row.full_name,
        "username": row.username,
        "role_name": role.name if role else None,
        "is_developer": _is_developer_account(row),
    }


@router.post("/auth/change-password", status_code=204)
async def change_password(body: ChangePasswordIn, request: Request, session: AsyncSession = Depends(get_session)):
    row = await session.get(AppUser, request.state.user_id)
    if not row or not verify_password(body.current_password, row.password_hash):
        raise HTTPException(400, "Current password is incorrect")

    row.password_hash = hash_password(body.new_password)
    other_sessions = (await session.execute(
        select(UserSession).where(
            UserSession.user_id == row.id,
            UserSession.id != request.state.session_id,
        )
    )).scalars().all()
    for auth_session in other_sessions:
        await session.delete(auth_session)
    await session.commit()


@router.post("/auth/login")
async def login(body: LoginIn, request: Request, response: Response, session: AsyncSession = Depends(get_session)):
    await ensure_default_roles(session)
    await ensure_developer(session)
    username = body.username.strip().lower()
    row = (await session.execute(select(AppUser).where(AppUser.username == username))).scalars().first()
    if not row or not row.active or not verify_password(body.password, row.password_hash):
        raise HTTPException(401, "Invalid username or password")
    token = new_session_token()
    expires_at = utc_now() + SESSION_LIFETIME
    session.add(UserSession(user_id=row.id, token_hash=hash_session_token(token), expires_at=expires_at))
    await session.commit()
    response.set_cookie(
        SESSION_COOKIE_NAME,
        token,
        max_age=int(SESSION_LIFETIME.total_seconds()),
        httponly=True,
        secure=request.url.scheme == "https",
        samesite="lax",
        path="/",
    )
    role = await session.get(Role, row.role_id) if row.role_id else None
    return {
        "id": row.id,
        "full_name": row.full_name,
        "username": row.username,
        "role_name": role.name if role else None,
        "is_developer": _is_developer_account(row),
    }


@router.post("/auth/logout", status_code=204)
async def logout(request: Request, response: Response, session: AsyncSession = Depends(get_session)):
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if token:
        auth_session = (await session.execute(
            select(UserSession).where(UserSession.token_hash == hash_session_token(token))
        )).scalars().first()
        if auth_session:
            await session.delete(auth_session)
            await session.commit()
    response.delete_cookie(
        SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=request.url.scheme == "https",
        samesite="lax",
    )
