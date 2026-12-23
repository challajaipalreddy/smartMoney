from datetime import datetime
from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from ..database import get_db
from ..exports import generate_receipt_pdf
from ..finance import ZERO, compute_suggested_payment_split, q2, rebuild_loan_balances
from ..helpers import log_audit, next_code, record_payment_transaction
from ..models import AppSettings, Borrower, LedgerEntry, Loan, Payment, User
from ..schemas import PaymentCreate, PaymentReverseRequest
from ..security import get_current_user, require_admin

router = APIRouter(prefix="/api/payments", tags=["payments"])


def _serialize_payment(p: Payment) -> dict:
    return {
        "id": p.id,
        "receipt_number": p.receipt_number,
        "loan_id": p.loan_id,
        "loan_code": p.loan.loan_code if p.loan else "",
        "borrower_id": p.borrower_id,
        "borrower_code": p.borrower.borrower_code if p.borrower else "",
        "borrower_name": p.borrower.full_name if p.borrower else "",
        "payment_date": p.payment_date.isoformat(),
        "amount_received": float(p.amount_received),
        "payment_method": p.payment_method,
        "transaction_ref": p.transaction_ref,
        "principal_portion": float(p.principal_portion),
        "interest_portion": float(p.interest_portion),
        "late_fee": float(p.late_fee),
        "remarks": p.remarks,
        "is_reversed": p.is_reversed,
        "reversed_at": p.reversed_at.isoformat() if p.reversed_at else None,
        "reversal_reason": p.reversal_reason,
        "remaining_principal": float(p.loan.remaining_principal) if p.loan else 0.0,
        "created_at": p.created_at.isoformat(),
    }


@router.get("/suggest-split")
def suggest_split(
    loan_id: int = Query(...),
    amount_received: Decimal = Query(..., gt=0),
    late_fee: Decimal = Query(default=Decimal("0.00"), ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    loan = db.query(Loan).filter(Loan.id == loan_id).first()
    if not loan:
        raise HTTPException(status_code=404, detail="Loan not found")
    split = compute_suggested_payment_split(loan, amount_received, late_fee)
    return {k: float(v) for k, v in split.items()}


@router.get("")
def list_payments(
    borrower_id: Optional[int] = Query(default=None),
    loan_id: Optional[int] = Query(default=None),
    payment_method: Optional[str] = Query(default=None),
    include_reversed: bool = Query(default=True),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Payment)
    if borrower_id:
        query = query.filter(Payment.borrower_id == borrower_id)
    if loan_id:
        query = query.filter(Payment.loan_id == loan_id)
    if payment_method and payment_method != "all":
        query = query.filter(Payment.payment_method == payment_method)
    if not include_reversed:
        query = query.filter(Payment.is_reversed == False)

    rows = query.order_by(Payment.payment_date.desc(), Payment.id.desc()).all()
    return [_serialize_payment(p) for p in rows]


@router.post("", status_code=201)
def create_payment(
    payload: PaymentCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    loan = db.query(Loan).filter(Loan.id == payload.loan_id).first()
    if not loan:
        raise HTTPException(status_code=404, detail="Loan not found")
    if loan.borrower_id != payload.borrower_id:
        raise HTTPException(status_code=400, detail="Selected loan does not belong to the selected borrower")
    if loan.status == "closed":
        raise HTTPException(status_code=400, detail="This loan is already closed")

    borrower = db.query(Borrower).filter(Borrower.id == payload.borrower_id).first()
    if not borrower:
        raise HTTPException(status_code=404, detail="Borrower not found")

    try:
        pmt = record_payment_transaction(
            db,
            loan=loan,
            borrower=borrower,
            payment_date=payload.payment_date,
            amount_received=payload.amount_received,
            payment_method=payload.payment_method,
            principal_portion=payload.principal_portion,
            interest_portion=payload.interest_portion,
            late_fee=payload.late_fee,
            transaction_ref=payload.transaction_ref,
            remarks=payload.remarks,
            recorded_by_user=current_user,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    db.commit()
    db.refresh(pmt)
    return _serialize_payment(pmt)


@router.post("/{payment_id}/reverse")
def reverse_payment(
    payment_id: int,
    payload: PaymentReverseRequest,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    pmt = db.query(Payment).filter(Payment.id == payment_id).first()
    if not pmt:
        raise HTTPException(status_code=404, detail="Payment not found")
    if pmt.is_reversed:
        raise HTTPException(status_code=400, detail="Payment is already reversed")

    pmt.is_reversed = True
    pmt.reversed_at = datetime.utcnow()
    pmt.reversal_reason = payload.reason.strip()
    pmt.reversed_by = current_user.id

    loan = pmt.loan
    db.flush()
    db.refresh(loan)
    rebuild_loan_balances(loan)

    # Mark original ledger entry as reversed and append an immutable reversal counter-entry
    orig_entry = db.query(LedgerEntry).filter(LedgerEntry.payment_id == pmt.id).first()
    if orig_entry:
        orig_entry.status = "reversed"

    rev_code = next_code(db, LedgerEntry, "transaction_code", "REV", pad=5)
    db.add(
        LedgerEntry(
            transaction_code=rev_code,
            borrower_id=pmt.borrower_id,
            loan_id=pmt.loan_id,
            payment_id=pmt.id,
            entry_type="reversal",
            transaction_date=datetime.utcnow().date(),
            principal_amount=-q2(pmt.principal_portion),
            interest_amount=-q2(pmt.interest_portion),
            fee_amount=-q2(pmt.late_fee),
            total_amount=-q2(pmt.amount_received),
            payment_method=pmt.payment_method,
            remaining_loan_balance=q2(loan.remaining_principal),
            description=f"Reversal of {pmt.receipt_number}: {payload.reason.strip()}",
            status="completed",
            created_by=current_user.id,
        )
    )
    log_audit(
        db,
        current_user,
        "REVERSE_PAYMENT",
        "payment",
        pmt.receipt_number,
        f"Reversed {pmt.receipt_number} ({pmt.amount_received}): {payload.reason.strip()}",
    )
    db.commit()
    db.refresh(pmt)
    return _serialize_payment(pmt)


@router.get("/{payment_id}/receipt.pdf")
def download_receipt_pdf(
    payment_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pmt = db.query(Payment).filter(Payment.id == payment_id).first()
    if not pmt:
        raise HTTPException(status_code=404, detail="Payment not found")
    settings = db.query(AppSettings).first()
    pdf_bytes = generate_receipt_pdf(pmt, pmt.loan, pmt.borrower, settings)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{pmt.receipt_number}_receipt.pdf"'},
    )
