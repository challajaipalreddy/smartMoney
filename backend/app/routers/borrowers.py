from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Optional
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..config import UPLOAD_DIR
from ..database import get_db
from ..exports import generate_table_pdf
from ..finance import ZERO, q2
from ..helpers import log_audit, next_code
from ..models import AppSettings, Borrower, Loan, Payment, User
from ..schemas import BorrowerCreate, BorrowerUpdate
from ..security import encrypt_sensitive, get_current_user, mask_id_number, require_admin

router = APIRouter(prefix="/api/borrowers", tags=["borrowers"])


def _serialize_borrower(b: Borrower) -> dict:
    loans = b.loans or []
    total_borrowed = q2(sum((Decimal(l.principal_amount) for l in loans), ZERO))
    total_principal_repaid = q2(sum((Decimal(l.principal_recovered) for l in loans), ZERO))
    total_interest_paid = q2(sum((Decimal(l.interest_collected) for l in loans), ZERO))
    total_repaid = q2(total_principal_repaid + total_interest_paid + sum((Decimal(l.late_fees_collected) for l in loans), ZERO))
    outstanding_balance = q2(sum((Decimal(l.remaining_principal) for l in loans if l.status != "closed"), ZERO))
    active_loans_count = sum(1 for l in loans if l.status in ("active", "overdue"))
    overdue_loans_count = sum(1 for l in loans if l.status == "overdue")

    return {
        "id": b.id,
        "borrower_code": b.borrower_code,
        "full_name": b.full_name,
        "mobile": b.mobile,
        "alt_mobile": b.alt_mobile,
        "address": b.address,
        "photo_url": b.photo_url,
        "id_type": b.id_type,
        "id_number_masked": b.id_number_masked,
        "date_registered": b.date_registered.isoformat() if b.date_registered else None,
        "notes": b.notes,
        "status": b.status,
        "total_borrowed": float(total_borrowed),
        "total_repaid": float(total_repaid),
        "total_principal_repaid": float(total_principal_repaid),
        "total_interest_paid": float(total_interest_paid),
        "outstanding_balance": float(outstanding_balance),
        "loans_count": len(loans),
        "active_loans_count": active_loans_count,
        "overdue_loans_count": overdue_loans_count,
    }


@router.get("")
def list_borrowers(
    q: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Borrower)
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                Borrower.full_name.ilike(term),
                Borrower.mobile.ilike(term),
                Borrower.alt_mobile.ilike(term),
                Borrower.borrower_code.ilike(term),
            )
        )
    if status and status != "all":
        query = query.filter(Borrower.status == status)

    borrowers = query.order_by(Borrower.id.desc()).all()
    return [_serialize_borrower(b) for b in borrowers]


@router.post("", status_code=201)
def create_borrower(
    payload: BorrowerCreate,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    code = next_code(db, Borrower, "borrower_code", "BRW")
    b = Borrower(
        borrower_code=code,
        full_name=payload.full_name.strip(),
        mobile=payload.mobile.strip(),
        alt_mobile=payload.alt_mobile.strip() if payload.alt_mobile else None,
        address=payload.address,
        photo_url=payload.photo_url,
        id_type=payload.id_type,
        id_number_encrypted=encrypt_sensitive(payload.id_number),
        id_number_masked=mask_id_number(payload.id_number),
        date_registered=payload.date_registered or date.today(),
        notes=payload.notes,
        status=payload.status,
    )
    db.add(b)
    db.flush()
    log_audit(db, current_user, "CREATE_BORROWER", "borrower", code, f"Registered borrower {b.full_name}")
    db.commit()
    db.refresh(b)
    return _serialize_borrower(b)


@router.post("/upload-photo")
async def upload_borrower_photo(
    file: UploadFile = File(...),
    current_user: User = Depends(require_admin),
):
    ext = Path(file.filename or "photo.png").suffix.lower()
    if ext not in (".png", ".jpg", ".jpeg", ".webp"):
        raise HTTPException(status_code=400, detail="Only PNG, JPG, or WEBP images are allowed")
    filename = f"brw_{uuid.uuid4().hex[:12]}{ext}"
    dest = UPLOAD_DIR / filename
    content = await file.read()
    if len(content) > 4 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image size must be under 4 MB")
    dest.write_bytes(content)
    return {"photo_url": f"/uploads/{filename}"}


@router.get("/{borrower_id}")
def get_borrower_profile(
    borrower_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    b = db.query(Borrower).filter(Borrower.id == borrower_id).first()
    if not b:
        raise HTTPException(status_code=404, detail="Borrower not found")

    base = _serialize_borrower(b)
    loans_data = []
    for l in sorted(b.loans, key=lambda x: x.issue_date, reverse=True):
        pending_int = ZERO
        next_due = None
        for inst in sorted(l.installments, key=lambda i: i.installment_number):
            if inst.status != "paid":
                pending_int = q2(pending_int + max(ZERO, q2(Decimal(inst.interest_due) - Decimal(inst.interest_paid))))
                if next_due is None:
                    next_due = inst.due_date.isoformat()
        loans_data.append(
            {
                "id": l.id,
                "loan_code": l.loan_code,
                "principal_amount": float(l.principal_amount),
                "interest_rate_monthly": float(l.interest_rate_monthly),
                "interest_method": l.interest_method,
                "repayment_frequency": l.repayment_frequency,
                "duration_count": l.duration_count,
                "installment_amount": float(l.installment_amount),
                "issue_date": l.issue_date.isoformat(),
                "status": l.status,
                "remaining_principal": float(l.remaining_principal),
                "principal_recovered": float(l.principal_recovered),
                "interest_collected": float(l.interest_collected),
                "pending_interest": float(pending_int),
                "next_payment_date": next_due,
                "total_paid": float(q2(Decimal(l.principal_recovered) + Decimal(l.interest_collected) + Decimal(l.late_fees_collected))),
            }
        )

    pmts = (
        db.query(Payment)
        .filter(Payment.borrower_id == b.id)
        .order_by(Payment.payment_date.desc(), Payment.id.desc())
        .all()
    )
    loan_code_map = {l.id: l.loan_code for l in b.loans}
    payments_data = [
        {
            "id": p.id,
            "receipt_number": p.receipt_number,
            "loan_id": p.loan_id,
            "loan_code": loan_code_map.get(p.loan_id, "-"),
            "payment_date": p.payment_date.isoformat(),
            "amount_received": float(p.amount_received),
            "principal_portion": float(p.principal_portion),
            "interest_portion": float(p.interest_portion),
            "late_fee": float(p.late_fee),
            "payment_method": p.payment_method,
            "transaction_ref": p.transaction_ref,
            "remarks": p.remarks,
            "is_reversed": p.is_reversed,
        }
        for p in pmts
    ]

    return {
        **base,
        "loans": loans_data,
        "payments": payments_data,
    }


@router.put("/{borrower_id}")
def update_borrower(
    borrower_id: int,
    payload: BorrowerUpdate,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    b = db.query(Borrower).filter(Borrower.id == borrower_id).first()
    if not b:
        raise HTTPException(status_code=404, detail="Borrower not found")

    if payload.full_name is not None:
        b.full_name = payload.full_name.strip()
    if payload.mobile is not None:
        b.mobile = payload.mobile.strip()
    if payload.alt_mobile is not None:
        b.alt_mobile = payload.alt_mobile.strip() or None
    if payload.address is not None:
        b.address = payload.address
    if payload.photo_url is not None:
        b.photo_url = payload.photo_url
    if payload.id_type is not None:
        b.id_type = payload.id_type
    if payload.id_number is not None and payload.id_number.strip():
        b.id_number_encrypted = encrypt_sensitive(payload.id_number)
        b.id_number_masked = mask_id_number(payload.id_number)
    if payload.notes is not None:
        b.notes = payload.notes
    if payload.status is not None:
        if payload.status == "inactive" and any(l.status in ("active", "overdue") for l in b.loans):
            raise HTTPException(status_code=400, detail="Cannot deactivate borrower with active or overdue loans.")
        b.status = payload.status

    log_audit(db, current_user, "UPDATE_BORROWER", "borrower", b.borrower_code, f"Updated borrower {b.full_name}")
    db.commit()
    db.refresh(b)
    return _serialize_borrower(b)


@router.delete("/{borrower_id}")
def deactivate_borrower(
    borrower_id: int,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    b = db.query(Borrower).filter(Borrower.id == borrower_id).first()
    if not b:
        raise HTTPException(status_code=404, detail="Borrower not found")
    if any(l.status in ("active", "overdue") for l in b.loans):
        raise HTTPException(status_code=400, detail="Cannot deactivate borrower with active or overdue loans.")
    b.status = "inactive"
    log_audit(db, current_user, "DEACTIVATE_BORROWER", "borrower", b.borrower_code, f"Deactivated borrower {b.full_name}")
    db.commit()
    return {"message": "Borrower deactivated", "status": "inactive"}


@router.get("/{borrower_id}/statement.pdf")
def download_borrower_statement(
    borrower_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    b = db.query(Borrower).filter(Borrower.id == borrower_id).first()
    if not b:
        raise HTTPException(status_code=404, detail="Borrower not found")
    settings = db.query(AppSettings).first()
    sym = settings.currency_symbol if settings else "₹"
    biz = settings.business_name if settings else "SmartMoney Capital"
    prefix = "Rs. " if sym == "₹" else f"{sym} "

    pmts = (
        db.query(Payment)
        .filter(Payment.borrower_id == b.id, Payment.is_reversed == False)
        .order_by(Payment.payment_date.asc())
        .all()
    )
    loan_map = {l.id: l.loan_code for l in b.loans}
    summary = _serialize_borrower(b)

    headers = ["Date", "Receipt #", "Loan ID", "Method", "Principal", "Interest", "Late Fee", "Total Paid"]
    rows = [
        [
            p.payment_date.strftime("%d %b %Y"),
            p.receipt_number,
            loan_map.get(p.loan_id, "-"),
            p.payment_method,
            f"{prefix}{float(p.principal_portion):,.2f}",
            f"{prefix}{float(p.interest_portion):,.2f}",
            f"{prefix}{float(p.late_fee):,.2f}",
            f"{prefix}{float(p.amount_received):,.2f}",
        ]
        for p in pmts
    ]
    subtitle = (
        f"Borrower: {b.full_name} ({b.borrower_code}) | Mobile: {b.mobile} | "
        f"Borrowed: {prefix}{summary['total_borrowed']:,.2f} | Repaid: {prefix}{summary['total_repaid']:,.2f} | "
        f"Outstanding Principal: {prefix}{summary['outstanding_balance']:,.2f}"
    )
    pdf_bytes = generate_table_pdf(
        title="Borrower Account Statement",
        subtitle=subtitle,
        headers=headers,
        rows=rows or [["-", "-", "-", "-", "0.00", "0.00", "0.00", "0.00"]],
        business_name=biz,
        landscape_mode=True,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{b.borrower_code}_statement.pdf"'},
    )
