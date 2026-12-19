import os
import uuid
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models.tables import Post, User
from ..security import get_current_user

router = APIRouter()
ALLOWED_MIME = {"video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov", "image/jpeg": ".jpg", "image/png": ".png"}


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_post(
    title: str = Form(..., min_length=3, max_length=140),
    content: str = Form(..., min_length=5, max_length=3000),
    media: Optional[UploadFile] = File(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    post_type = "text"
    media_path = None
    if media is not None:
        if media.content_type not in ALLOWED_MIME:
            raise HTTPException(status_code=400, detail="Unsupported media type")
        data = await media.read()
        if len(data) > settings.MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=400, detail="File exceeds 25MB size cap")
        upload_dir = Path(settings.UPLOAD_DIR).resolve()
        upload_dir.mkdir(parents=True, exist_ok=True)
        filename = f"{uuid.uuid4()}{ALLOWED_MIME[media.content_type]}"
        target = (upload_dir / filename).resolve()
        if not str(target).startswith(str(upload_dir) + os.sep):
            raise HTTPException(status_code=400, detail="Invalid upload path")
        target.write_bytes(data)
        post_type = "video" if media.content_type.startswith("video/") else "image"
        media_path = filename

    post = Post(user_id=current_user.id, title=title, content=content, post_type=post_type, media_path=media_path)
    db.add(post)
    db.commit()
    db.refresh(post)
    return post


@router.get("")
def list_posts(db: Session = Depends(get_db)):
    return db.query(Post).order_by(Post.created_at.desc()).all()


@router.get("/{post_id}")
def get_post(post_id: int, db: Session = Depends(get_db)):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    return post
