from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.tables import AuditLog, User
from ..schemas.dto import LoginRequest, RegisterRequest
from ..security import create_access_token, get_current_user, hash_password, verify_password

router = APIRouter()


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    uname = payload.username.lower()
    if uname in ("admin", "soc_admin"):
        raise HTTPException(status_code=400, detail="Reserved username")
    if db.query(User).filter(User.username == uname).first():
        raise HTTPException(status_code=409, detail="Username already registered")

    user = User(
        username=uname,
        display_name=payload.display_name,
        bio=payload.bio,
        role="user",
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.flush()
    db.add(
        AuditLog(
            actor_user_id=user.id,
            actor_username=user.username,
            action="USER_REGISTERED",
            target_type="user",
            target_id=str(user.id),
            details="Simulated platform account created.",
        )
    )
    db.commit()
    db.refresh(user)
    token = create_access_token({"sub": str(user.id), "role": user.role})
    return {"access_token": token, "token_type": "bearer", "user": {"id": user.id, "username": user.username, "role": user.role}}


@router.post("/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == payload.username.lower()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    token = create_access_token({"sub": str(user.id), "role": user.role})
    return {"access_token": token, "token_type": "bearer", "user": {"id": user.id, "username": user.username, "role": user.role}}


@router.get("/me")
def me(current_user: User = Depends(get_current_user)):
    return {
        "id": current_user.id,
        "username": current_user.username,
        "display_name": current_user.display_name,
        "role": current_user.role,
        "bio": current_user.bio,
        "created_at": current_user.created_at,
    }
