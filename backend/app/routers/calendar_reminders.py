import calendar
from datetime import date, timedelta
from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..finance import ZERO, q2
from ..helpers import log_audit, sync_loan_statuses_and_notifications
from ..models import AppSettings, Installment, Loan, User
from ..security import get_current_user

router = APIRouter(prefix="/api/calendar", tags=["calendar"])


@router.get("")
def get_calendar_data(
    year: Optional[int] = Query(default=None),
    month: Optional[int] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sync_loan_statuses_and_notifications(db)
    today = date.today()
    yr = year or today.year
    mo = month or today.month
    last_day = calendar.monthrange(yr, mo)[1]
    month_start = date(yr, mo, 1)
    month_end = date(yr, mo, last_day)

    settings = db.query(AppSettings).first()
    due_soon_days = settings.due_soon_days if settings else 3
    soon_cutoff = today + timedelta(days=due_soon_days)
    sym = settings.currency_symbol if settings else "₹"
    biz = settings.business_name if settings else "SmartMoney Capital"
    wa_tpl = settings.whatsapp_template if settings else ""
    sms_tpl = settings.sms_template if settings else ""

    all_insts = (
        db.query(Installment)
        .join(Loan)
        .filter(Loan.status != "renewed")
        .order_by(Installment.due_date.asc())
        .all()
    )

    def _classify(inst: Installment) -> str:
        if inst.status == "paid":
            return "green"  # Paid
        if inst.due_date < today:
            return "red"  # Overdue
        if today <= inst.due_date <= soon_cutoff:
            return "yellow"  # Due soon
        return "blue"  # Upcoming

    def _item(inst: Installment) -> dict:
        loan = inst.loan
        brw = loan.borrower
        rem_principal = max(ZERO, q2(Decimal(inst.principal_due) - Decimal(inst.principal_paid)))
        rem_interest = max(ZERO, q2(Decimal(inst.interest_due) - Decimal(inst.interest_paid)))
        rem_total = q2(rem_principal + rem_interest)
        paid_total = q2(Decimal(inst.principal_paid) + Decimal(inst.interest_paid))
        color = _classify(inst)
        display_amt = paid_total if inst.status == "paid" else rem_total

        ctx = {
            "borrower_name": brw.full_name,
            "business_name": biz,
            "amount": f"{sym}{float(rem_total):,.2f}",
            "loan_code": loan.loan_code,
            "due_date": inst.due_date.strftime("%d %b %Y"),
            "remaining_principal": f"{sym}{float(loan.remaining_principal):,.2f}",
        }
        try:
            wa_msg = wa_tpl.format(**ctx)
        except Exception:
            wa_msg = f"Reminder for {loan.loan_code}: {ctx['amount']} due on {ctx['due_date']}."
        try:
            sms_msg = sms_tpl.format(**ctx)
        except Exception:
            sms_msg = wa_msg

        return {
            "installment_id": inst.id,
            "loan_id": loan.id,
            "loan_code": loan.loan_code,
            "borrower_id": brw.id,
            "borrower_name": brw.full_name,
            "borrower_mobile": brw.mobile,
            "installment_number": inst.installment_number,
            "due_date": inst.due_date.isoformat(),
            "amount_due": float(display_amt),
            "remaining_due": float(rem_total),
            "status": inst.status,
            "color": color,
            "whatsapp_message": wa_msg,
            "sms_message": sms_msg,
        }

    month_events = [_item(i) for i in all_insts if month_start <= i.due_date <= month_end]

    tomorrow = today + timedelta(days=1)
    week_end = today + timedelta(days=7)
    cur_month_start = date(today.year, today.month, 1)
    cur_month_end = date(today.year, today.month, calendar.monthrange(today.year, today.month)[1])

    unpaid = [i for i in all_insts if i.status != "paid" and i.loan.status in ("active", "overdue")]

    todays_collections = [_item(i) for i in unpaid if i.due_date == today]
    tomorrows_collections = [_item(i) for i in unpaid if i.due_date == tomorrow]
    this_week_collections = [_item(i) for i in unpaid if today <= i.due_date <= week_end]
    this_month_expected = [_item(i) for i in unpaid if cur_month_start <= i.due_date <= cur_month_end]
    overdue_borrowers = [_item(i) for i in unpaid if i.due_date < today]

    return {
        "year": yr,
        "month": mo,
        "events": month_events,
        "buckets": {
            "today": todays_collections,
            "tomorrow": tomorrows_collections,
            "this_week": this_week_collections,
            "this_month": this_month_expected,
            "overdue": overdue_borrowers,
        },
        "templates": {
            "whatsapp": wa_tpl,
            "sms": sms_tpl,
        },
    }


@router.post("/log-reminder")
def log_reminder_sent(
    loan_id: int,
    channel: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    loan = db.query(Loan).filter(Loan.id == loan_id).first()
    code = loan.loan_code if loan else str(loan_id)
    log_audit(db, current_user, "SEND_REMINDER", "loan", code, f"Opened {channel} payment reminder for {code}")
    db.commit()
    return {"ok": True}
