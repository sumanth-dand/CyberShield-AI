from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from .database import Base, engine
from .routes import admin, auth, comments, complaints, detection, evidence, posts, youtube

Base.metadata.create_all(bind=engine)

limiter = Limiter(key_func=get_remote_address)
app = FastAPI(
    title="CyberShield AI API",
    description="Academic prototype for AI cyberbullying detection, SHA-256 evidence management, and Ganache blockchain verification.",
    version="1.0.0",
)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(auth.router, prefix="/auth", tags=["Authentication"])
app.include_router(posts.router, prefix="/posts", tags=["Posts"])
app.include_router(comments.router, tags=["Comments"])
app.include_router(detection.router, prefix="/detection", tags=["AI Detection"])
app.include_router(evidence.router, prefix="/evidence", tags=["Evidence"])
app.include_router(admin.router, prefix="/admin", tags=["Admin SOC"])
app.include_router(complaints.router, prefix="/complaints", tags=["Complaints"])
app.include_router(youtube.router, prefix="/youtube", tags=["YouTube Data API v3"])
