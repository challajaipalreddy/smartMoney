from datetime import date, timedelta
from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from ..database import get_db
from ..exports import generate_table_pdf
from ..finance import ZERO, add_months_with_due_day, generate_repayment_schedule, period_rate_decimal, q2, step_due_date
from ..helpers import create_loan_with_schedule, log_audit, record_payment_transaction
from ..models import AppSettings, Borrower, Loan, User
from ..schemas import EarlyClosureRequest, LoanCreate, LoanRenewRequest, SchedulePreviewRequest
from ..security import get_current_user, require_admin

router = APIRouter(prefix="/api/loans", tags=["loans"])


def _serialize_loan_summary(l: Loan) -> dict:
    pending_int = ZERO
    next_due_date = None
    remaining_installments = 0
    overdue_count = 0
    current_period_interest = ZERO
    for inst in sorted(l.installments, key=lambda x: x.installment_number):
        if inst.status != "paid":
            remaining_installments += 1
            rem_i = max(ZERO, q2(Decimal(inst.interest_due) - Decimal(inst.interest_paid)))
            pending_int = q2(pending_int + rem_i)
            if next_due_date is None:
                next_due_date = inst.due_date.isoformat()
                current_period_interest = rem_i
        if inst.status == "overdue":
            overdue_count += 1

    rem_p = q2(l.remaining_principal)
    monthly_int = q2(rem_p * (Decimal(l.interest_rate_monthly) / Decimal("100")))
    weekly_int = q2(monthly_int / Decimal("4"))
    if current_period_interest == ZERO and rem_p > ZERO:
        r = period_rate_decimal(Decimal(l.interest_rate_monthly), l.repayment_frequency, l.custom_interval_days)
        current_period_interest = q2(rem_p * r)
    full_payoff_amount = q2(rem_p + current_period_interest)

    return {
        "id": l.id,
        "loan_code": l.loan_code,
        "borrower_id": l.borrower_id,
        "borrower_code": l.borrower.borrower_code if l.borrower else "",
        "borrower_name": l.borrower.full_name if l.borrower else "",
        "borrower_mobile": l.borrower.mobile if l.borrower else "",
        "parent_loan_id": l.parent_loan_id,
        "principal_amount": float(l.principal_amount),
        "interest_rate_monthly": float(l.interest_rate_monthly),
        "interest_method": l.interest_method,
        "repayment_frequency": l.repayment_frequency,
        "custom_interval_days": l.custom_interval_days,
        "duration_count": l.duration_count,
        "installment_amount": float(l.installment_amount),
        "issue_date": l.issue_date.isoformat(),
        "first_repayment_date": l.first_repayment_date.isoformat(),
        "payment_due_day": l.payment_due_day,
        "processing_fee": float(l.processing_fee),
        "status": l.status,
        "notes": l.notes,
        "disclosure_text": l.disclosure_text,
        "total_interest_expected": float(l.total_interest_expected),
        "total_payable": float(l.total_payable),
        "remaining_principal": float(l.remaining_principal),
        "principal_recovered": float(l.principal_recovered),
        "interest_collected": float(l.interest_collected),
        "late_fees_collected": float(l.late_fees_collected),
        "pending_interest": float(pending_int),
        "current_period_interest": float(current_period_interest),
        "monthly_interest_amount": float(monthly_int),
        "weekly_interest_amount": float(weekly_int),
        "full_payoff_amount": float(full_payoff_amount),
        "next_due_date": next_due_date,
        "remaining_installments": remaining_installments,
        "overdue_count": overdue_count,
        "closed_date": l.closed_date.isoformat() if l.closed_date else None,
    }


@router.post("/preview")
def preview_loan_schedule(payload: SchedulePreviewRequest, current_user: User = Depends(get_current_user)):
    default_first = (
        date.today() + timedelta(days=7)
        if payload.repayment_frequency == "weekly"
        else add_months_with_due_day(date.today(), 1, payload.payment_due_day)
    )
    first_dt = payload.first_repayment_date or default_first
    due_day = payload.payment_due_day or first_dt.day
    sched = generate_repayment_schedule(
        principal_amount=payload.principal_amount,
        monthly_rate_percent=payload.interest_rate_monthly,
        duration_count=payload.duration_count,
        interest_method=payload.interest_method,
        repayment_frequency=payload.repayment_frequency,
        first_repayment_date=first_dt,
        payment_due_day=due_day,
        custom_interval_days=payload.custom_interval_days,
        custom_installment_amount=payload.custom_installment_amount,
    )
    monthly_int = q2(Decimal(payload.principal_amount) * (Decimal(payload.interest_rate_monthly) / Decimal("100")))
    weekly_int = q2(monthly_int / Decimal("4"))
    return {
        "installment_amount": float(sched.installment_amount),
        "first_period_interest": float(sched.period_interest_first),
        "monthly_interest": float(monthly_int),
        "weekly_interest": float(weekly_int),
        "total_interest": float(sched.total_interest),
        "total_payable": float(sched.total_payable),
        "warning": sched.warning,
        "schedule": [
            {
                "installment_number": r.installment_number,
                "due_date": r.due_date.isoformat(),
                "opening_principal": float(r.opening_principal),
                "principal_due": float(r.principal_due),
                "interest_due": float(r.interest_due),
                "total_due": float(r.total_due),
                "closing_principal": float(r.closing_principal),
            }
            for r in sched.rows
        ],
    }


@router.get("")
def list_loans(
    status: Optional[str] = Query(default=None),
    borrower_id: Optional[int] = Query(default=None),
    q: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Loan).join(Borrower)
    if status and status != "all":
        query = query.filter(Loan.status == status)
    if borrower_id:
        query = query.filter(Loan.borrower_id == borrower_id)
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter((Loan.loan_code.ilike(term)) | (Borrower.full_name.ilike(term)) | (Borrower.mobile.ilike(term)))

    loans = query.order_by(Loan.id.desc()).all()
    return [_serialize_loan_summary(l) for l in loans]


@router.post("", status_code=201)
def create_loan(
    payload: LoanCreate,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    borrower = db.query(Borrower).filter(Borrower.id == payload.borrower_id).first()
    if not borrower:
        raise HTTPException(status_code=404, detail="Borrower not found")
    if borrower.status != "active":
        raise HTTPException(status_code=400, detail="Cannot issue a loan to an inactive borrower")

    default_first = (
        payload.issue_date + timedelta(days=7)
        if payload.repayment_frequency == "weekly"
        else add_months_with_due_day(payload.issue_date, 1, payload.payment_due_day)
    )
    first_dt = payload.first_repayment_date or default_first
    due_day = payload.payment_due_day or first_dt.day

    loan = create_loan_with_schedule(
        db,
        borrower=borrower,
        principal_amount=payload.principal_amount,
        interest_rate_monthly=payload.interest_rate_monthly,
        interest_method=payload.interest_method,
        repayment_frequency=payload.repayment_frequency,
        duration_count=payload.duration_count,
        issue_date=payload.issue_date,
        first_repayment_date=first_dt,
        payment_due_day=due_day,
        custom_interval_days=payload.custom_interval_days,
        custom_installment_amount=payload.custom_installment_amount,
        processing_fee=payload.processing_fee,
        notes=payload.notes,
        disclosure_text=payload.disclosure_text,
        parent_loan_id=payload.parent_loan_id,
        created_by_user=current_user,
    )

    if payload.past_periods_paid > 0:
        r = period_rate_decimal(
            Decimal(loan.interest_rate_monthly),
            loan.repayment_frequency,
            loan.custom_interval_days,
        )
        period_int = q2(Decimal(loan.principal_amount) * r)
        for idx in range(payload.past_periods_paid):
            if loan.status == "closed":
                break
            p_dt = step_due_date(first_dt, idx, loan.repayment_frequency, due_day, loan.custom_interval_days)
            if loan.interest_method == "interest_only":
                p_amt = ZERO
                i_amt = period_int
                tot_amt = period_int
            else:
                insts = sorted(loan.installments, key=lambda x: x.installment_number)
                if idx >= len(insts):
                    break
                inst = insts[idx]
                p_amt = Decimal(inst.principal_due)
                i_amt = Decimal(inst.interest_due)
                tot_amt = Decimal(inst.total_due)
                p_dt = inst.due_date
            record_payment_transaction(
                db,
                loan=loan,
                borrower=borrower,
                payment_date=p_dt,
                amount_received=tot_amt,
                payment_method=payload.past_payment_method if payload.past_payment_method in ("Cash", "UPI", "Bank Transfer", "Other") else "Cash",
                principal_portion=p_amt,
                interest_portion=i_amt,
                late_fee=ZERO,
                remarks=f"Prior period #{idx + 1} paid (old loan entry)",
                recorded_by_user=current_user,
            )

    db.commit()
    db.refresh(loan)
    return _serialize_loan_summary(loan)


@router.get("/{loan_id}")
def get_loan_detail(
    loan_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    loan = db.query(Loan).filter(Loan.id == loan_id).first()
    if not loan:
        raise HTTPException(status_code=404, detail="Loan not found")
    summary = _serialize_loan_summary(loan)
    installments = [
        {
            "id": i.id,
            "installment_number": i.installment_number,
            "due_date": i.due_date.isoformat(),
            "opening_principal": float(i.opening_principal),
            "principal_due": float(i.principal_due),
            "interest_due": float(i.interest_due),
            "total_due": float(i.total_due),
            "closing_principal": float(i.closing_principal),
            "principal_paid": float(i.principal_paid),
            "interest_paid": float(i.interest_paid),
            "late_fee_paid": float(i.late_fee_paid),
            "status": i.status,
            "paid_date": i.paid_date.isoformat() if i.paid_date else None,
        }
        for i in sorted(loan.installments, key=lambda x: x.installment_number)
    ]
    payments = [
        {
            "id": p.id,
            "receipt_number": p.receipt_number,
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
        for p in sorted(loan.payments, key=lambda x: (x.payment_date, x.id), reverse=True)
    ]
    return {**summary, "installments": installments, "payments": payments}


@router.get("/{loan_id}/early-closure-quote")
def get_early_closure_quote(
    loan_id: int,
    closure_date: Optional[date] = Query(default=None),
    foreclosure_fee: Decimal = Query(default=Decimal("0.00")),
    interest_waiver: Decimal = Query(default=Decimal("0.00")),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    loan = db.query(Loan).filter(Loan.id == loan_id).first()
    if not loan:
        raise HTTPException(status_code=404, detail="Loan not found")
    if loan.status == "closed":
        raise HTTPException(status_code=400, detail="Loan is already closed")

    c_date = closure_date or date.today()
    # Unpaid interest on installments due up to closure date (or at least current open period interest)
    due_unpaid_interest = ZERO
    for inst in sorted(loan.installments, key=lambda x: x.installment_number):
        if inst.due_date <= c_date and inst.status != "paid":
            due_unpaid_interest = q2(
                due_unpaid_interest + max(ZERO, q2(Decimal(inst.interest_due) - Decimal(inst.interest_paid)))
            )

    # If no due_unpaid_interest up to closure_date, compute prorated accrued interest since last paid/issue date
    if due_unpaid_interest == ZERO and Decimal(loan.remaining_principal) > ZERO:
        paid_dates = [p.payment_date for p in loan.payments if not p.is_reversed]
        last_dt = max(paid_dates) if paid_dates else loan.issue_date
        days_elapsed = max(0, (c_date - last_dt).days)
        if days_elapsed > 0:
            monthly_frac = Decimal(loan.interest_rate_monthly) / Decimal("100")
            base_p = Decimal(loan.principal_amount) if loan.interest_method == "flat" else Decimal(loan.remaining_principal)
            due_unpaid_interest = q2(base_p * monthly_frac * (Decimal(days_elapsed) / Decimal("30")))

    fee = max(ZERO, q2(foreclosure_fee))
    waiver = min(due_unpaid_interest, max(ZERO, q2(interest_waiver)))
    net_interest = q2(due_unpaid_interest - waiver)
    total_settlement = q2(Decimal(loan.remaining_principal) + net_interest + fee)

    return {
        "loan_id": loan.id,
        "loan_code": loan.loan_code,
        "closure_date": c_date.isoformat(),
        "remaining_principal": float(loan.remaining_principal),
        "accrued_or_due_interest": float(due_unpaid_interest),
        "interest_waiver": float(waiver),
        "net_interest_payable": float(net_interest),
        "foreclosure_fee": float(fee),
        "total_settlement_amount": float(total_settlement),
    }


@router.post("/{loan_id}/early-close")
def execute_early_closure(
    loan_id: int,
    payload: EarlyClosureRequest,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    loan = db.query(Loan).filter(Loan.id == loan_id).first()
    if not loan:
        raise HTTPException(status_code=404, detail="Loan not found")
    if loan.status == "closed":
        raise HTTPException(status_code=400, detail="Loan is already closed")

    quote = get_early_closure_quote(
        loan_id=loan_id,
        closure_date=payload.closure_date,
        foreclosure_fee=payload.foreclosure_fee,
        interest_waiver=payload.interest_waiver,
        current_user=current_user,
        db=db,
    )
    pmt = record_payment_transaction(
        db,
        loan=loan,
        borrower=loan.borrower,
        payment_date=payload.closure_date,
        amount_received=Decimal(str(quote["total_settlement_amount"])),
        payment_method=payload.payment_method,
        principal_portion=Decimal(str(quote["remaining_principal"])),
        interest_portion=Decimal(str(quote["net_interest_payable"])),
        late_fee=Decimal(str(quote["foreclosure_fee"])),
        transaction_ref=payload.transaction_ref,
        remarks=payload.remarks or f"Early loan closure settlement for {loan.loan_code}",
        entry_type="closure",
        recorded_by_user=current_user,
    )
    loan.status = "closed"
    loan.closed_date = payload.closure_date
    log_audit(db, current_user, "EARLY_CLOSE_LOAN", "loan", loan.loan_code, f"Closed {loan.loan_code} via {pmt.receipt_number}")
    db.commit()
    db.refresh(loan)
    return {"message": "Loan closed successfully", "receipt_number": pmt.receipt_number, "loan": _serialize_loan_summary(loan)}


@router.post("/{loan_id}/renew")
def renew_loan(
    loan_id: int,
    payload: LoanRenewRequest,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    old_loan = db.query(Loan).filter(Loan.id == loan_id).first()
    if not old_loan:
        raise HTTPException(status_code=404, detail="Original loan not found")

    if old_loan.status in ("active", "overdue"):
        old_loan.status = "renewed"
        old_loan.closed_date = payload.issue_date

    due_day = payload.payment_due_day or payload.first_repayment_date.day
    new_loan = create_loan_with_schedule(
        db,
        borrower=old_loan.borrower,
        principal_amount=payload.new_principal_amount,
        interest_rate_monthly=payload.interest_rate_monthly,
        interest_method=payload.interest_method,
        repayment_frequency=payload.repayment_frequency,
        duration_count=payload.duration_count,
        issue_date=payload.issue_date,
        first_repayment_date=payload.first_repayment_date,
        payment_due_day=due_day,
        custom_interval_days=payload.custom_interval_days,
        custom_installment_amount=payload.custom_installment_amount,
        processing_fee=payload.processing_fee,
        notes=payload.notes or f"Renewed from {old_loan.loan_code}",
        parent_loan_id=old_loan.id,
        created_by_user=current_user,
    )
    log_audit(db, current_user, "RENEW_LOAN", "loan", new_loan.loan_code, f"Renewed {old_loan.loan_code} -> {new_loan.loan_code}")
    db.commit()
    db.refresh(new_loan)
    return _serialize_loan_summary(new_loan)


@router.get("/{loan_id}/schedule.pdf")
def download_loan_schedule_pdf(
    loan_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    loan = db.query(Loan).filter(Loan.id == loan_id).first()
    if not loan:
        raise HTTPException(status_code=404, detail="Loan not found")
    settings = db.query(AppSettings).first()
    sym = settings.currency_symbol if settings else "₹"
    biz = settings.business_name if settings else "SmartMoney Capital"
    prefix = "Rs. " if sym == "₹" else f"{sym} "

    headers = ["#", "Due Date", "Opening Bal", "Principal", "Interest", "Installment", "Paid", "Status"]
    rows = [
        [
            str(i.installment_number),
            i.due_date.strftime("%d %b %Y"),
            f"{prefix}{float(i.opening_principal):,.2f}",
            f"{prefix}{float(i.principal_due):,.2f}",
            f"{prefix}{float(i.interest_due):,.2f}",
            f"{prefix}{float(i.total_due):,.2f}",
            f"{prefix}{float(q2(Decimal(i.principal_paid) + Decimal(i.interest_paid))):,.2f}",
            i.status.upper(),
        ]
        for i in sorted(loan.installments, key=lambda x: x.installment_number)
    ]
    subtitle = (
        f"Loan {loan.loan_code} | Borrower: {loan.borrower.full_name} ({loan.borrower.mobile}) | "
        f"Principal: {prefix}{float(loan.principal_amount):,.2f} | Rate: {loan.interest_rate_monthly}%/mo ({loan.interest_method.title()})"
    )
    pdf_bytes = generate_table_pdf(
        title="Loan Repayment Schedule & Disclosure",
        subtitle=subtitle,
        headers=headers,
        rows=rows,
        business_name=biz,
        footer_note=loan.disclosure_text or "",
        landscape_mode=True,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{loan.loan_code}_schedule.pdf"'},
    )
