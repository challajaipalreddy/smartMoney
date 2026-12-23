import base64
import hashlib
import os
from pathlib import Path
from cryptography.fernet import Fernet

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
UPLOAD_DIR = BASE_DIR / "uploads"
DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def _normalize_db_url(raw_url: str) -> str:
    if raw_url.startswith("postgres://"):
        return raw_url.replace("postgres://", "postgresql+psycopg2://", 1)
    if raw_url.startswith("postgresql://") and "+psycopg2" not in raw_url:
        return raw_url.replace("postgresql://", "postgresql+psycopg2://", 1)
    return raw_url


_RAW_DB_URL = os.getenv("SMARTMONEY_DATABASE_URL") or os.getenv("DATABASE_URL")
DATABASE_URL = (
    _normalize_db_url(_RAW_DB_URL)
    if _RAW_DB_URL
    else f"sqlite:///{(DATA_DIR / 'smartmoney.db').as_posix()}"
)

_SECRET_FILE = DATA_DIR / ".secret_key"
_FERNET_FILE = DATA_DIR / ".fernet_key"


def _load_or_create(path: Path, generator) -> str:
    if path.exists():
        return path.read_text(encoding="utf-8").strip()
    val = generator()
    path.write_text(val, encoding="utf-8")
    return val


SECRET_KEY = (
    os.getenv("SMARTMONEY_SECRET_KEY")
    or os.getenv("SECRET_KEY")
    or _load_or_create(_SECRET_FILE, lambda: Fernet.generate_key().decode("utf-8"))
)


def _resolve_fernet_key() -> str:
    env_key = os.getenv("SMARTMONEY_ENCRYPTION_KEY") or os.getenv("ENCRYPTION_KEY")
    if env_key:
        try:
            Fernet(env_key.encode("utf-8"))
            return env_key
        except Exception:
            pass
    if os.getenv("SMARTMONEY_SECRET_KEY") or os.getenv("SECRET_KEY"):
        # Deterministically derive a valid 32-byte url-safe base64 Fernet key from SECRET_KEY
        digest = hashlib.sha256(SECRET_KEY.encode("utf-8")).digest()
        return base64.urlsafe_b64encode(digest).decode("utf-8")
    return _load_or_create(_FERNET_FILE, lambda: Fernet.generate_key().decode("utf-8"))


ENCRYPTION_KEY = _resolve_fernet_key()

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("SMARTMONEY_TOKEN_EXPIRE_MINUTES", "720"))
CORS_ORIGINS = os.getenv(
    "SMARTMONEY_CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000",
).split(",")
