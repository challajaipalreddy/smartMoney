from datetime import date, timedelta
from decimal import Decimal
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..finance import ZERO, add_months_with_due_day, q2
from ..helpers import sync_loan_statuses_and_notifications
from ..models import Borrower, Installment, LedgerEntry, Loan, Payment, User
from ..security import get_current_user

router = APIRouter(prefix="/api", tags=["dashboard"])


@router.get("/dashboard")
def get_dashboard(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    sync_loan_statuses_and_notifications(db)
    today = date.today()

    loans = db.query(Loan).all()
    borrowers_count = db.query(Borrower).count()
    active_borrowers_count = db.query(Borrower).filter(Borrower.status == "active").count()

    total_capital_invested = q2(sum((Decimal(l.principal_amount) for l in loans), ZERO))
    total_loan_amount = total_capital_invested
    total_principal_recovered = q2(sum((Decimal(l.principal_recovered) for l in loans), ZERO))
    total_interest_earned = q2(sum((Decimal(l.interest_collected) for l in loans), ZERO))
    total_late_fees = q2(sum((Decimal(l.late_fees_collected) for l in loans), ZERO))
    total_amount_received = q2(total_principal_recovered + total_interest_earned + total_late_fees)
    outstanding_principal = q2(sum((Decimal(l.remaining_principal) for l in loans if l.status != "closed"), ZERO))

    active_loans = [l for l in loans if l.status in ("active", "overdue")]
    overdue_installments = (
        db.query(Installment)
        .join(Loan)
        .filter(Loan.status.in_(["active", "overdue"]), Installment.status == "overdue")
        .all()
    )

    # Pending interest: due & unpaid interest across active/overdue loans
    pending_interest = ZERO
    for l in active_loans:
        for inst in l.installments:
            if inst.status != "paid":
                pending_interest = q2(pending_interest + max(ZERO, q2(Decimal(inst.interest_due) - Decimal(inst.interest_paid))))

    # Monthly charts (last 7 months including current month)
    months = []
    start_month = date(today.year, today.month, 1)
    for offset in range(-6, 1):
        m_start = add_months_with_due_day(start_month, offset, 1)
        next_m = add_months_with_due_day(m_start, 1, 1)
        m_end = next_m - timedelta(days=1)
        months.append((m_start, m_end, m_start.strftime("%b %y")))

    all_payments = db.query(Payment).filter(Payment.is_reversed == False).all()

    monthly_stats = []
    for m_start, m_end, label in months:
        lent = q2(sum((Decimal(l.principal_amount) for l in loans if m_start <= l.issue_date <= m_end), ZERO))
        pmts = [p for p in all_payments if m_start <= p.payment_date <= m_end]
        repaid = q2(sum((Decimal(p.amount_received) for p in pmts), ZERO))
        principal_col = q2(sum((Decimal(p.principal_portion) for p in pmts), ZERO))
        interest_col = q2(sum((Decimal(p.interest_portion) for p in pmts), ZERO))

        # Cumulative outstanding at end of month
        issued_to_date = q2(sum((Decimal(l.principal_amount) for l in loans if l.issue_date <= m_end), ZERO))
        recovered_to_date = q2(
            sum((Decimal(p.principal_portion) for p in all_payments if p.payment_date <= m_end), ZERO)
        )
        outstanding_eom = max(ZERO, q2(issued_to_date - recovered_to_date))

        monthly_stats.append(
            {
                "month": label,
                "lent": float(lent),
                "repaid": float(repaid),
                "principal": float(principal_col),
                "interest": float(interest_col),
                "outstanding": float(outstanding_eom),
            }
        )

    # Recent transactions
    recent_entries = (
        db.query(LedgerEntry)
        .order_by(LedgerEntry.transaction_date.desc(), LedgerEntry.id.desc())
        .limit(8)
        .all()
    )
    borrower_map = {b.id: b for b in db.query(Borrower).all()}
    loan_map = {l.id: l for l in loans}

    recent_transactions = [
        {
            "id": e.id,
            "transaction_code": e.transaction_code,
            "borrower_id": e.borrower_id,
            "borrower_name": borrower_map[e.borrower_id].full_name if e.borrower_id in borrower_map else "-",
            "loan_id": e.loan_id,
            "loan_code": loan_map[e.loan_id].loan_code if e.loan_id in loan_map else "-",
            "entry_type": e.entry_type,
            "transaction_date": e.transaction_date.isoformat(),
            "principal_amount": float(e.principal_amount),
            "interest_amount": float(e.interest_amount),
            "total_amount": float(e.total_amount),
            "payment_method": e.payment_method,
            "status": e.status,
        }
        for e in recent_entries
    ]

    # Upcoming & overdue payment reminders (next 7 days + overdue)
    upcoming_window = today + timedelta(days=7)
    due_insts = (
        db.query(Installment)
        .join(Loan)
        .filter(
            Loan.status.in_(["active", "overdue"]),
            Installment.status != "paid",
            Installment.due_date <= upcoming_window,
        )
        .order_by(Installment.due_date.asc())
        .limit(10)
        .all()
    )
    upcoming_reminders = []
    for inst in due_insts:
        loan = loan_map.get(inst.loan_id)
        brw = borrower_map.get(loan.borrower_id) if loan else None
        due_amt = q2(
            (Decimal(inst.principal_due) - Decimal(inst.principal_paid))
            + (Decimal(inst.interest_due) - Decimal(inst.interest_paid))
        )
        upcoming_reminders.append(
            {
                "installment_id": inst.id,
                "loan_id": inst.loan_id,
                "loan_code": loan.loan_code if loan else "",
                "borrower_id": brw.id if brw else None,
                "borrower_name": brw.full_name if brw else "",
                "borrower_mobile": brw.mobile if brw else "",
                "installment_number": inst.installment_number,
                "due_date": inst.due_date.isoformat(),
                "amount_due": float(due_amt),
                "status": "overdue" if inst.due_date < today else ("due_today" if inst.due_date == today else "due_soon"),
            }
        )

    return {
        "cards": {
            "total_capital_invested": float(total_capital_invested),
            "total_loan_amount": float(total_loan_amount),
            "total_amount_received": float(total_amount_received),
            "total_principal_recovered": float(total_principal_recovered),
            "total_interest_earned": float(total_interest_earned),
            "outstanding_principal": float(outstanding_principal),
            "pending_interest": float(pending_interest),
            "total_active_loans": len(active_loans),
            "total_borrowers": borrowers_count,
            "active_borrowers": active_borrowers_count,
            "overdue_payments_count": len(overdue_installments),
            "overdue_amount": float(
                q2(
                    sum(
                        (
                            (Decimal(i.principal_due) - Decimal(i.principal_paid))
                            + (Decimal(i.interest_due) - Decimal(i.interest_paid))
                            for i in overdue_installments
                        ),
                        ZERO,
                    )
                )
            ),
        },
        "charts": monthly_stats,
        "recent_transactions": recent_transactions,
        "upcoming_reminders": upcoming_reminders,
    }
