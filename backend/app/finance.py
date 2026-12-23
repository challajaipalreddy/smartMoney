import calendar
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import List, Optional

TWO_PLACES = Decimal("0.01")
ZERO = Decimal("0.00")


def q2(value: Decimal | float | int | str) -> Decimal:
    return Decimal(str(value)).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def add_months_with_due_day(base_date: date, months: int, due_day: Optional[int] = None) -> date:
    total_months = (base_date.year * 12 + (base_date.month - 1)) + months
    year = total_months // 12
    month = (total_months % 12) + 1
    target_day = due_day if due_day else base_date.day
    max_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(target_day, max_day))


def step_due_date(
    first_repayment_date: date,
    index_zero_based: int,
    frequency: str,
    due_day: Optional[int] = None,
    custom_interval_days: Optional[int] = None,
) -> date:
    if index_zero_based == 0:
        return first_repayment_date
    if frequency == "monthly":
        return add_months_with_due_day(first_repayment_date, index_zero_based, due_day or first_repayment_date.day)
    if frequency == "weekly":
        return first_repayment_date + timedelta(days=7 * index_zero_based)
    interval = custom_interval_days if (custom_interval_days and custom_interval_days > 0) else 30
    return first_repayment_date + timedelta(days=interval * index_zero_based)


def period_rate_decimal(
    monthly_rate_percent: Decimal,
    frequency: str,
    custom_interval_days: Optional[int] = None,
) -> Decimal:
    monthly_frac = Decimal(str(monthly_rate_percent)) / Decimal("100")
    if frequency == "monthly":
        return monthly_frac
    if frequency == "weekly":
        # 4 weeks per month: e.g., 1500/month -> 375/week
        return monthly_frac / Decimal("4")
    interval = Decimal(str(custom_interval_days if (custom_interval_days and custom_interval_days > 0) else 30))
    return monthly_frac * (interval / Decimal("30"))


@dataclass
class ScheduleRow:
    installment_number: int
    due_date: date
    opening_principal: Decimal
    principal_due: Decimal
    interest_due: Decimal
    total_due: Decimal
    closing_principal: Decimal


@dataclass
class ScheduleResult:
    installment_amount: Decimal
    period_interest_first: Decimal
    total_interest: Decimal
    total_payable: Decimal
    rows: List[ScheduleRow]
    warning: Optional[str] = None


def generate_repayment_schedule(
    principal_amount: Decimal,
    monthly_rate_percent: Decimal,
    duration_count: int,
    interest_method: str,
    repayment_frequency: str = "monthly",
    first_repayment_date: Optional[date] = None,
    payment_due_day: Optional[int] = None,
    custom_interval_days: Optional[int] = None,
    custom_installment_amount: Optional[Decimal] = None,
) -> ScheduleResult:
    P = q2(principal_amount)
    n = int(duration_count)
    if P <= ZERO or n <= 0:
        raise ValueError("Principal and duration must be positive.")

    start_date = first_repayment_date or (
        date.today() + timedelta(days=7)
        if repayment_frequency == "weekly"
        else add_months_with_due_day(date.today(), 1, payment_due_day)
    )
    due_day = payment_due_day or start_date.day
    r = period_rate_decimal(Decimal(str(monthly_rate_percent)), repayment_frequency, custom_interval_days)
    warning: Optional[str] = None

    rows: List[ScheduleRow] = []

    if interest_method == "interest_only":
        # Interest-only / Extendable lending:
        # Periods 1..n-1 collect interest only; final period collects principal + interest (or extends 1 period when interest is paid).
        period_interest = q2(P * r)
        for idx in range(n):
            inst_no = idx + 1
            due_dt = step_due_date(start_date, idx, repayment_frequency, due_day, custom_interval_days)
            is_last = inst_no == n
            principal_due = P if is_last else ZERO
            closing = ZERO if is_last else P
            total_due = q2(principal_due + period_interest)
            rows.append(
                ScheduleRow(
                    installment_number=inst_no,
                    due_date=due_dt,
                    opening_principal=P,
                    principal_due=principal_due,
                    interest_due=period_interest,
                    total_due=total_due,
                    closing_principal=closing,
                )
            )
        default_inst = period_interest if n > 1 else q2(P + period_interest)

    elif interest_method == "flat":
        period_interest = q2(P * r)
        base_principal = (P / Decimal(n)).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

        if custom_installment_amount is not None and q2(custom_installment_amount) > ZERO:
            target_inst = q2(custom_installment_amount)
            if target_inst <= period_interest and period_interest > ZERO:
                warning = (
                    "Custom installment does not exceed period interest; remaining principal will be settled in the final installment."
                )
            remaining = P
            for idx in range(n):
                inst_no = idx + 1
                due_dt = step_due_date(start_date, idx, repayment_frequency, due_day, custom_interval_days)
                opening = remaining
                interest_due = period_interest if opening > ZERO else ZERO
                if inst_no == n:
                    principal_due = opening
                else:
                    principal_candidate = max(ZERO, target_inst - interest_due)
                    principal_due = min(opening, principal_candidate)
                total_due = q2(principal_due + interest_due)
                closing = q2(opening - principal_due)
                rows.append(
                    ScheduleRow(
                        installment_number=inst_no,
                        due_date=due_dt,
                        opening_principal=opening,
                        principal_due=principal_due,
                        interest_due=interest_due,
                        total_due=total_due,
                        closing_principal=closing,
                    )
                )
                remaining = closing
            default_inst = target_inst
        else:
            remaining = P
            for idx in range(n):
                inst_no = idx + 1
                due_dt = step_due_date(start_date, idx, repayment_frequency, due_day, custom_interval_days)
                opening = remaining
                principal_due = opening if inst_no == n else min(opening, base_principal)
                interest_due = period_interest
                total_due = q2(principal_due + interest_due)
                closing = q2(opening - principal_due)
                rows.append(
                    ScheduleRow(
                        installment_number=inst_no,
                        due_date=due_dt,
                        opening_principal=opening,
                        principal_due=principal_due,
                        interest_due=interest_due,
                        total_due=total_due,
                        closing_principal=closing,
                    )
                )
                remaining = closing
            default_inst = rows[0].total_due if rows else ZERO

    elif interest_method == "reducing":
        if custom_installment_amount is not None and q2(custom_installment_amount) > ZERO:
            emi = q2(custom_installment_amount)
        elif r == ZERO:
            emi = (P / Decimal(n)).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
        else:
            one_plus_r_pow = (Decimal("1") + r) ** n
            emi = q2((P * r * one_plus_r_pow) / (one_plus_r_pow - Decimal("1")))

        first_interest = q2(P * r)
        if custom_installment_amount is not None and emi <= first_interest and first_interest > ZERO:
            warning = (
                "Custom installment is less than or equal to the first period's interest; final installment absorbs remaining principal."
            )

        remaining = P
        for idx in range(n):
            inst_no = idx + 1
            due_dt = step_due_date(start_date, idx, repayment_frequency, due_day, custom_interval_days)
            opening = remaining
            interest_due = q2(opening * r) if opening > ZERO else ZERO
            if inst_no == n:
                principal_due = opening
                total_due = q2(principal_due + interest_due)
            else:
                if opening <= ZERO:
                    principal_due = ZERO
                    total_due = ZERO
                else:
                    principal_candidate = max(ZERO, q2(emi - interest_due))
                    principal_due = min(opening, principal_candidate)
                    total_due = q2(principal_due + interest_due)
            closing = q2(opening - principal_due)
            rows.append(
                ScheduleRow(
                    installment_number=inst_no,
                    due_date=due_dt,
                    opening_principal=opening,
                    principal_due=principal_due,
                    interest_due=interest_due,
                    total_due=total_due,
                    closing_principal=closing,
                )
            )
            remaining = closing
        default_inst = emi
    else:
        raise ValueError(f"Unsupported interest method: {interest_method}")

    total_interest = q2(sum((row.interest_due for row in rows), ZERO))
    total_payable = q2(sum((row.total_due for row in rows), ZERO))
    first_period_int = rows[0].interest_due if rows else ZERO

    return ScheduleResult(
        installment_amount=default_inst,
        period_interest_first=first_period_int,
        total_interest=total_interest,
        total_payable=total_payable,
        rows=rows,
        warning=warning,
    )


def compute_suggested_payment_split(loan, amount_received: Decimal, late_fee: Decimal = ZERO) -> dict:
    """
    Suggests how `amount_received` splits into interest_portion and principal_portion.
    """
    amt = q2(amount_received)
    fee = q2(late_fee)
    net_for_loan = max(ZERO, q2(amt - fee))

    pending_interest = ZERO
    for inst in loan.installments:
        if inst.status != "paid":
            rem_int = max(ZERO, q2(Decimal(inst.interest_due) - Decimal(inst.interest_paid)))
            pending_interest = q2(pending_interest + rem_int)

    next_unpaid_int = ZERO
    for inst in sorted(loan.installments, key=lambda x: x.installment_number):
        rem_int = max(ZERO, q2(Decimal(inst.interest_due) - Decimal(inst.interest_paid)))
        if rem_int > ZERO:
            next_unpaid_int = rem_int
            break

    due_interest_to_date = ZERO
    today = date.today()
    for inst in loan.installments:
        if inst.due_date <= today and inst.status != "paid":
            due_interest_to_date = q2(
                due_interest_to_date + max(ZERO, q2(Decimal(inst.interest_due) - Decimal(inst.interest_paid)))
            )

    target_interest = due_interest_to_date if due_interest_to_date > ZERO else next_unpaid_int
    interest_portion = min(net_for_loan, target_interest, pending_interest)
    principal_portion = min(Decimal(loan.remaining_principal), q2(net_for_loan - interest_portion))
    leftover = q2(net_for_loan - interest_portion - principal_portion)
    if leftover > ZERO:
        extra_int = min(leftover, max(ZERO, q2(pending_interest - interest_portion)))
        interest_portion = q2(interest_portion + extra_int)

    return {
        "interest_portion": q2(interest_portion),
        "principal_portion": q2(principal_portion),
        "late_fee": fee,
        "pending_interest_total": pending_interest,
        "remaining_principal": q2(loan.remaining_principal),
    }


def _rebuild_interest_only_installments(loan, active_payments, today: date) -> tuple[Decimal, Decimal, Decimal]:
    """
    Reconstructs installment rows for `interest_only` loans:
    Each settled interest/partial-principal period becomes a paid row, and while principal > 0
    there is an active next-due row with interest recalculated on the remaining principal.
    """
    from .models import Installment

    P = q2(loan.principal_amount)
    r = period_rate_decimal(
        Decimal(loan.interest_rate_monthly),
        loan.repayment_frequency,
        loan.custom_interval_days,
    )

    total_principal_paid = ZERO
    total_interest_paid = ZERO
    total_late_fees = ZERO

    # Build target row dicts deterministically from active payments
    row_specs = []
    remaining = P
    period_idx = 0
    cur_due = step_due_date(
        loan.first_repayment_date,
        0,
        loan.repayment_frequency,
        loan.payment_due_day,
        loan.custom_interval_days,
    )
    cur_int_due = q2(remaining * r)
    cur_int_paid = ZERO
    cur_prin_paid = ZERO
    cur_fee_paid = ZERO
    cur_paid_date = None

    for pmt in active_payments:
        p_amt = q2(pmt.principal_portion)
        i_amt = q2(pmt.interest_portion)
        f_amt = q2(pmt.late_fee)

        total_principal_paid = q2(total_principal_paid + p_amt)
        total_interest_paid = q2(total_interest_paid + i_amt)
        total_late_fees = q2(total_late_fees + f_amt)

        cur_int_paid = q2(cur_int_paid + i_amt)
        cur_prin_paid = q2(cur_prin_paid + p_amt)
        cur_fee_paid = q2(cur_fee_paid + f_amt)
        cur_paid_date = pmt.payment_date

        # If this period's interest is fully paid (or principal is fully settled), close this period row
        # and roll remaining principal forward by 1 period!
        if (cur_int_paid >= cur_int_due and cur_int_due > ZERO) or (remaining - cur_prin_paid <= ZERO) or (cur_int_due == ZERO and cur_prin_paid > ZERO):
            closing = max(ZERO, q2(remaining - cur_prin_paid))
            row_specs.append(
                {
                    "installment_number": period_idx + 1,
                    "due_date": cur_due,
                    "opening_principal": remaining,
                    "principal_due": cur_prin_paid,
                    "interest_due": max(cur_int_due, cur_int_paid),
                    "total_due": q2(cur_prin_paid + max(cur_int_due, cur_int_paid)),
                    "closing_principal": closing,
                    "principal_paid": cur_prin_paid,
                    "interest_paid": cur_int_paid,
                    "late_fee_paid": cur_fee_paid,
                    "status": "paid",
                    "paid_date": cur_paid_date,
                }
            )
            remaining = closing
            if remaining <= ZERO:
                break
            period_idx += 1
            cur_due = step_due_date(
                loan.first_repayment_date,
                period_idx,
                loan.repayment_frequency,
                loan.payment_due_day,
                loan.custom_interval_days,
            )
            cur_int_due = q2(remaining * r)
            cur_int_paid = ZERO
            cur_prin_paid = ZERO
            cur_fee_paid = ZERO
            cur_paid_date = None

    # If principal still remains, ensure current open installment row exists
    if remaining > ZERO:
        open_status = "overdue" if cur_due < today else ("partial" if (cur_int_paid > ZERO or cur_prin_paid > ZERO) else "pending")
        row_specs.append(
            {
                "installment_number": period_idx + 1,
                "due_date": cur_due,
                "opening_principal": remaining,
                "principal_due": remaining,
                "interest_due": cur_int_due,
                "total_due": q2(remaining + cur_int_due),
                "closing_principal": ZERO,
                "principal_paid": cur_prin_paid,
                "interest_paid": cur_int_paid,
                "late_fee_paid": cur_fee_paid,
                "status": open_status,
                "paid_date": cur_paid_date,
            }
        )

    # Mutate loan.installments in-place cleanly for SQLAlchemy cascade
    existing = sorted(loan.installments, key=lambda x: x.installment_number)
    for idx, spec in enumerate(row_specs):
        if idx < len(existing):
            inst = existing[idx]
            for k, v in spec.items():
                setattr(inst, k, v)
        else:
            loan.installments.append(Installment(loan_id=loan.id, **spec))

    # Remove any extra rows beyond len(row_specs)
    if len(existing) > len(row_specs):
        for extra in existing[len(row_specs) :]:
            loan.installments.remove(extra)

    loan.total_interest_expected = q2(sum((Decimal(s["interest_due"]) for s in row_specs), ZERO))
    loan.total_payable = q2(P + loan.total_interest_expected)
    loan.duration_count = len(row_specs)
    loan.installment_amount = q2(remaining * r) if remaining > ZERO else q2(P * r)

    return total_principal_paid, total_interest_paid, total_late_fees


def rebuild_loan_balances(loan, reference_date: Optional[date] = None) -> None:
    """
    Deterministically recomputes installment allocations and loan summary totals
    from all active (non-reversed) payments. Preserves exact accounting invariants.
    """
    today = reference_date or date.today()
    active_payments = sorted(
        [p for p in loan.payments if not p.is_reversed],
        key=lambda p: (p.payment_date, p.id or 0),
    )

    if loan.interest_method == "interest_only":
        total_principal_paid, total_interest_paid, total_late_fees = _rebuild_interest_only_installments(
            loan, active_payments, today
        )
        has_overdue = any(i.status == "overdue" for i in loan.installments)
        loan.principal_recovered = min(q2(loan.principal_amount), total_principal_paid)
        loan.remaining_principal = max(ZERO, q2(Decimal(loan.principal_amount) - Decimal(loan.principal_recovered)))
        loan.interest_collected = total_interest_paid
        loan.late_fees_collected = total_late_fees
        if loan.status == "renewed":
            return
        if loan.remaining_principal <= ZERO:
            loan.status = "closed"
            if not loan.closed_date:
                loan.closed_date = active_payments[-1].payment_date if active_payments else today
        else:
            loan.closed_date = None
            loan.status = "overdue" if has_overdue else "active"
        return

    # Reset installment payments for fixed flat / reducing schedules
    for inst in loan.installments:
        inst.principal_paid = ZERO
        inst.interest_paid = ZERO
        inst.late_fee_paid = ZERO
        inst.paid_date = None
        inst.status = "overdue" if inst.due_date < today else "pending"

    total_principal_paid = ZERO
    total_interest_paid = ZERO
    total_late_fees = ZERO

    ordered_insts = sorted(loan.installments, key=lambda x: x.installment_number)

    for pmt in active_payments:
        p_rem = q2(pmt.principal_portion)
        i_rem = q2(pmt.interest_portion)
        f_rem = q2(pmt.late_fee)

        total_principal_paid = q2(total_principal_paid + p_rem)
        total_interest_paid = q2(total_interest_paid + i_rem)
        total_late_fees = q2(total_late_fees + f_rem)

        for inst in ordered_insts:
            if i_rem <= ZERO:
                break
            cap = max(ZERO, q2(Decimal(inst.interest_due) - Decimal(inst.interest_paid)))
            if cap > ZERO:
                take = min(i_rem, cap)
                inst.interest_paid = q2(Decimal(inst.interest_paid) + take)
                i_rem = q2(i_rem - take)
                if inst.paid_date is None or pmt.payment_date > inst.paid_date:
                    inst.paid_date = pmt.payment_date

        for inst in ordered_insts:
            if p_rem <= ZERO:
                break
            cap = max(ZERO, q2(Decimal(inst.principal_due) - Decimal(inst.principal_paid)))
            if cap > ZERO:
                take = min(p_rem, cap)
                inst.principal_paid = q2(Decimal(inst.principal_paid) + take)
                p_rem = q2(p_rem - take)
                if inst.paid_date is None or pmt.payment_date > inst.paid_date:
                    inst.paid_date = pmt.payment_date

        if f_rem > ZERO and ordered_insts:
            target = next(
                (
                    i
                    for i in ordered_insts
                    if Decimal(i.principal_paid) < Decimal(i.principal_due)
                    or Decimal(i.interest_paid) < Decimal(i.interest_due)
                ),
                ordered_insts[-1],
            )
            target.late_fee_paid = q2(Decimal(target.late_fee_paid) + f_rem)

    has_overdue = False
    for inst in ordered_insts:
        p_done = q2(inst.principal_paid) >= q2(inst.principal_due)
        i_done = q2(inst.interest_paid) >= q2(inst.interest_due)
        any_paid = q2(inst.principal_paid) > ZERO or q2(inst.interest_paid) > ZERO
        if p_done and i_done:
            inst.status = "paid"
        elif any_paid:
            if inst.due_date < today:
                inst.status = "overdue"
                has_overdue = True
            else:
                inst.status = "partial"
        else:
            if inst.due_date < today:
                inst.status = "overdue"
                has_overdue = True
            else:
                inst.status = "pending"

    loan.principal_recovered = min(q2(loan.principal_amount), total_principal_paid)
    loan.remaining_principal = max(ZERO, q2(Decimal(loan.principal_amount) - Decimal(loan.principal_recovered)))
    loan.interest_collected = total_interest_paid
    loan.late_fees_collected = total_late_fees

    if loan.status == "renewed":
        return

    if loan.remaining_principal <= ZERO:
        loan.status = "closed"
        if not loan.closed_date:
            loan.closed_date = active_payments[-1].payment_date if active_payments else today
        for inst in ordered_insts:
            if inst.status != "paid":
                inst.status = "paid"
    else:
        loan.closed_date = None
        loan.status = "overdue" if has_overdue else "active"
