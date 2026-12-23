from datetime import date, datetime
from decimal import Decimal
import json
from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from sqlalchemy.orm import Session

from ..database import get_db
from ..helpers import log_audit
from ..models import (
    AppSettings,
    AuditLog,
    Borrower,
    Installment,
    LedgerEntry,
    Loan,
    Notification,
    Payment,
    User,
)
from ..schemas import SettingsUpdate
from ..security import get_current_user, require_admin

router = APIRouter(prefix="/api", tags=["settings-backup"])


def _serialize_settings(s: AppSettings) -> dict:
    return {
        "business_name": s.business_name,
        "lender_name": s.lender_name,
        "lender_phone": s.lender_phone,
        "lender_address": s.lender_address,
        "currency_symbol": s.currency_symbol,
        "default_interest_rate": float(s.default_interest_rate),
        "default_interest_method": s.default_interest_method,
        "default_late_fee": float(s.default_late_fee),
        "due_soon_days": s.due_soon_days,
        "whatsapp_template": s.whatsapp_template,
        "sms_template": s.sms_template,
        "legal_disclosure": s.legal_disclosure,
    }


@router.get("/settings")
def get_settings(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = db.query(AppSettings).first()
    if not s:
        s = AppSettings(id=1)
        db.add(s)
        db.commit()
        db.refresh(s)
    return _serialize_settings(s)


@router.put("/settings")
def update_settings(
    payload: SettingsUpdate,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    s = db.query(AppSettings).first()
    if not s:
        s = AppSettings(id=1)
        db.add(s)
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(s, field, val)
    log_audit(db, current_user, "UPDATE_SETTINGS", "settings", "1", "Updated system & compliance settings")
    db.commit()
    db.refresh(s)
    return _serialize_settings(s)


@router.get("/audit-logs")
def get_audit_logs(current_user: User = Depends(require_admin), db: Session = Depends(get_db)):
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc(), AuditLog.id.desc()).limit(200).all()
    return [
        {
            "id": l.id,
            "username": l.username,
            "action": l.action,
            "entity_type": l.entity_type,
            "entity_id": l.entity_id,
            "details": l.details,
            "created_at": l.created_at.isoformat(),
        }
        for l in logs
    ]


def _model_to_dict(obj) -> dict:
    out = {}
    for col in obj.__table__.columns:
        v = getattr(obj, col.name)
        if isinstance(v, Decimal):
            out[col.name] = str(v)
        elif isinstance(v, (date, datetime)):
            out[col.name] = v.isoformat()
        else:
            out[col.name] = v
    return out


@router.get("/backup/export")
def export_full_backup(current_user: User = Depends(require_admin), db: Session = Depends(get_db)):
    payload = {
        "exported_at": datetime.utcnow().isoformat(),
        "version": "1.0",
        "settings": [_model_to_dict(x) for x in db.query(AppSettings).all()],
        "borrowers": [_model_to_dict(x) for x in db.query(Borrower).order_by(Borrower.id).all()],
        "loans": [_model_to_dict(x) for x in db.query(Loan).order_by(Loan.id).all()],
        "installments": [_model_to_dict(x) for x in db.query(Installment).order_by(Installment.id).all()],
        "payments": [_model_to_dict(x) for x in db.query(Payment).order_by(Payment.id).all()],
        "ledger_entries": [_model_to_dict(x) for x in db.query(LedgerEntry).order_by(LedgerEntry.id).all()],
        "notifications": [_model_to_dict(x) for x in db.query(Notification).order_by(Notification.id).all()],
    }
    log_audit(db, current_user, "EXPORT_BACKUP", "system", "backup", "Downloaded full JSON database backup")
    db.commit()
    raw = json.dumps(payload, indent=2).encode("utf-8")
    return Response(
        content=raw,
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="smartmoney_backup_{date.today().isoformat()}.json"'
        },
    )


def _parse_date(val):
    if not val:
        return None
    return date.fromisoformat(val[:10])


def _parse_dt(val):
    if not val:
        return None
    return datetime.fromisoformat(val)


@router.post("/backup/restore")
async def restore_full_backup(
    file: UploadFile = File(...),
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        data = json.loads((await file.read()).decode("utf-8"))
        if "borrowers" not in data or "loans" not in data:
            raise ValueError("Invalid SmartMoney backup file structure")

        # Clear transactional tables in FK-safe order (preserve users so active session stays valid)
        db.query(Notification).delete()
        db.query(LedgerEntry).delete()
        db.query(Payment).delete()
        db.query(Installment).delete()
        db.query(Loan).delete()
        db.query(Borrower).delete()
        db.query(AppSettings).delete()
        db.flush()

        for row in data.get("settings", []):
            row["default_interest_rate"] = Decimal(row["default_interest_rate"])
            row["default_late_fee"] = Decimal(row["default_late_fee"])
            row["updated_at"] = _parse_dt(row.get("updated_at")) or datetime.utcnow()
            db.add(AppSettings(**row))

        for row in data.get("borrowers", []):
            row["date_registered"] = _parse_date(row.get("date_registered")) or date.today()
            row["created_at"] = _parse_dt(row.get("created_at")) or datetime.utcnow()
            row["updated_at"] = _parse_dt(row.get("updated_at")) or datetime.utcnow()
            db.add(Borrower(**row))
        db.flush()

        for row in data.get("loans", []):
            for dec_f in (
                "principal_amount",
                "interest_rate_monthly",
                "installment_amount",
                "processing_fee",
                "total_interest_expected",
                "total_payable",
                "remaining_principal",
                "principal_recovered",
                "interest_collected",
                "late_fees_collected",
            ):
                row[dec_f] = Decimal(row[dec_f])
            for dt_f in ("issue_date", "first_repayment_date", "closed_date"):
                row[dt_f] = _parse_date(row.get(dt_f))
            row["created_at"] = _parse_dt(row.get("created_at")) or datetime.utcnow()
            row["updated_at"] = _parse_dt(row.get("updated_at")) or datetime.utcnow()
            db.add(Loan(**row))
        db.flush()

        for row in data.get("installments", []):
            for dec_f in (
                "opening_principal",
                "principal_due",
                "interest_due",
                "total_due",
                "closing_principal",
                "principal_paid",
                "interest_paid",
                "late_fee_paid",
            ):
                row[dec_f] = Decimal(row[dec_f])
            row["due_date"] = _parse_date(row["due_date"])
            row["paid_date"] = _parse_date(row.get("paid_date"))
            db.add(Installment(**row))
        db.flush()

        for row in data.get("payments", []):
            for dec_f in ("amount_received", "principal_portion", "interest_portion", "late_fee"):
                row[dec_f] = Decimal(row[dec_f])
            row["payment_date"] = _parse_date(row["payment_date"])
            row["reversed_at"] = _parse_dt(row.get("reversed_at"))
            row["created_at"] = _parse_dt(row.get("created_at")) or datetime.utcnow()
            db.add(Payment(**row))
        db.flush()

        for row in data.get("ledger_entries", []):
            for dec_f in ("principal_amount", "interest_amount", "fee_amount", "total_amount", "remaining_loan_balance"):
                row[dec_f] = Decimal(row[dec_f])
            row["transaction_date"] = _parse_date(row["transaction_date"])
            row["created_at"] = _parse_dt(row.get("created_at")) or datetime.utcnow()
            db.add(LedgerEntry(**row))

        for row in data.get("notifications", []):
            row["created_at"] = _parse_dt(row.get("created_at")) or datetime.utcnow()
            db.add(Notification(**row))

        log_audit(db, current_user, "RESTORE_BACKUP", "system", "restore", "Restored database from JSON backup")
        db.commit()
        return {"message": "Database restored successfully"}
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=f"Backup restore failed: {exc}")


@router.post("/backup/reset-all")
def reset_all_data(current_user: User = Depends(require_admin), db: Session = Depends(get_db)):
    db.query(Notification).delete()
    db.query(LedgerEntry).delete()
    db.query(Payment).delete()
    db.query(Installment).delete()
    db.query(Loan).delete()
    db.query(Borrower).delete()
    db.query(AuditLog).delete()
    db.flush()
    log_audit(db, current_user, "RESET_ALL_DATA", "system", "all", "Cleared all borrowers, loans, payments, and ledger records")
    db.commit()
    return {"message": "All borrowers, loans, payments, and ledger entries have been cleared."}

