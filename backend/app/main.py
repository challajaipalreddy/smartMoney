from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import BASE_DIR, CORS_ORIGINS, UPLOAD_DIR
from .database import Base, SessionLocal, engine
from .routers import (
    auth,
    borrowers,
    calculator,
    calendar_reminders,
    dashboard,
    ledger_reports,
    loans,
    notifications,
    payments,
    settings_backup,
)
from .seed import seed_initial_data


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="SmartMoney – Loan & Interest Management System",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

app.include_router(auth.router)
app.include_router(dashboard.router)
app.include_router(borrowers.router)
app.include_router(loans.router)
app.include_router(payments.router)
app.include_router(calculator.router)
app.include_router(calendar_reminders.router)
app.include_router(ledger_reports.router)
app.include_router(notifications.router)
app.include_router(settings_backup.router)


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "SmartMoney API"}


FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path.startswith("uploads/"):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.exists() and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST / "index.html"))

