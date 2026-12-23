from datetime import date, timedelta
from decimal import Decimal
from fastapi import APIRouter, Depends

from ..finance import add_months_with_due_day, generate_repayment_schedule, q2
from ..models import User
from ..schemas import SchedulePreviewRequest
from ..security import get_current_user

router = APIRouter(prefix="/api/calculator", tags=["calculator"])


@router.post("/compute")
def compute_loan_math(payload: SchedulePreviewRequest, current_user: User = Depends(get_current_user)):
    default_first = (
        date.today() + timedelta(days=7)
        if payload.repayment_frequency == "weekly"
        else add_months_with_due_day(date.today(), 1, payload.payment_due_day)
    )
    first_dt = payload.first_repayment_date or default_first
    due_day = payload.payment_due_day or first_dt.day

    selected = generate_repayment_schedule(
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
    full_payoff_1_month = q2(Decimal(payload.principal_amount) + monthly_int)
    full_payoff_1_week = q2(Decimal(payload.principal_amount) + weekly_int)

    flat_cmp = generate_repayment_schedule(
        principal_amount=payload.principal_amount,
        monthly_rate_percent=payload.interest_rate_monthly,
        duration_count=payload.duration_count,
        interest_method="flat",
        repayment_frequency=payload.repayment_frequency,
        first_repayment_date=first_dt,
        payment_due_day=due_day,
        custom_interval_days=payload.custom_interval_days,
    )
    reducing_cmp = generate_repayment_schedule(
        principal_amount=payload.principal_amount,
        monthly_rate_percent=payload.interest_rate_monthly,
        duration_count=payload.duration_count,
        interest_method="reducing",
        repayment_frequency=payload.repayment_frequency,
        first_repayment_date=first_dt,
        payment_due_day=due_day,
        custom_interval_days=payload.custom_interval_days,
    )

    return {
        "selected": {
            "method": payload.interest_method,
            "installment_amount": float(selected.installment_amount),
            "first_period_interest": float(selected.period_interest_first),
            "monthly_interest": float(monthly_int),
            "weekly_interest": float(weekly_int),
            "full_payoff_1_month": float(full_payoff_1_month),
            "full_payoff_1_week": float(full_payoff_1_week),
            "total_interest": float(selected.total_interest),
            "total_payable": float(selected.total_payable),
            "warning": selected.warning,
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
                for r in selected.rows
            ],
        },
        "comparison": {
            "flat": {
                "installment_amount": float(flat_cmp.installment_amount),
                "monthly_interest": float(flat_cmp.period_interest_first),
                "total_interest": float(flat_cmp.total_interest),
                "total_payable": float(flat_cmp.total_payable),
            },
            "reducing": {
                "installment_amount": float(reducing_cmp.installment_amount),
                "first_month_interest": float(reducing_cmp.period_interest_first),
                "total_interest": float(reducing_cmp.total_interest),
                "total_payable": float(reducing_cmp.total_payable),
            },
            "interest_savings_with_reducing": float(flat_cmp.total_interest - reducing_cmp.total_interest),
        },
    }
