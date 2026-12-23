from datetime import date, datetime, timedelta
from decimal import Decimal
from sqlalchemy.orm import Session

from .finance import ZERO, add_months_with_due_day, generate_repayment_schedule, q2, rebuild_loan_balances
from .models import AppSettings, AuditLog, Borrower, Installment, LedgerEntry, Loan, Notification, Payment


def next_code(db: Session, model, field_name: str, prefix: str, pad: int = 4) -> str:
    year = date.today().year
    full_prefix = f"{prefix}-{year}-"
    existing = db.query(getattr(model, field_name)).filter(getattr(model, field_name).like(f"{full_prefix}%")).all()
    max_num = 0
    for (val,) in existing:
        try:
            num = int(str(val).split("-")[-1])
            if num > max_num:
                max_num = num
        except ValueError:
            continue
    for obj in db.new:
        if isinstance(obj, model):
            val = getattr(obj, field_name, None)
            if val and str(val).startswith(full_prefix):
                try:
                    num = int(str(val).split("-")[-1])
                    if num > max_num:
                        max_num = num
                except ValueError:
                    continue
    return f"{full_prefix}{max_num + 1:0{pad}d}"


def log_audit(
    db: Session,
    user,
    action: str,
    entity_type: str,
    entity_id: str | int | None,
    details: str,
) -> None:
    entry = AuditLog(
        user_id=user.id if user else None,
        username=user.username if user else "system",
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        details=details,
    )
    db.add(entry)


def create_notification_once(
    db: Session,
    title: str,
    message: str,
    category: str,
    severity: str = "info",
    loan_id: int | None = None,
    borrower_id: int | None = None,
    event_key: str | None = None,
) -> None:
    if event_key:
        if any(isinstance(obj, Notification) and obj.event_key == event_key for obj in db.new):
            return
        exists = db.query(Notification.id).filter(Notification.event_key == event_key).first()
        if exists:
            return
    notif = Notification(
        title=title,
        message=message,
        category=category,
        severity=severity,
        related_loan_id=loan_id,
        related_borrower_id=borrower_id,
        event_key=event_key,
        is_read=False,
    )
    db.add(notif)


def sync_loan_statuses_and_notifications(db: Session) -> None:
    today = date.today()
    settings = db.query(AppSettings).first()
    due_soon_days = settings.due_soon_days if settings else 3
    soon_cutoff = today + timedelta(days=due_soon_days)

    loans = db.query(Loan).filter(Loan.status.in_(["active", "overdue"])).all()
    for loan in loans:
        rebuild_loan_balances(loan, reference_date=today)
        borrower_name = loan.borrower.full_name if loan.borrower else f"Borrower #{loan.borrower_id}"
        for inst in loan.installments:
            if inst.status == "overdue":
                create_notification_once(
                    db,
                    title=f"Overdue Installment — {loan.loan_code}",
                    message=f"{borrower_name} missed installment #{inst.installment_number} due on {inst.due_date.strftime('%d %b %Y')}.",
                    category="overdue",
                    severity="danger",
                    loan_id=loan.id,
                    borrower_id=loan.borrower_id,
                    event_key=f"overdue-{loan.id}-{inst.id}-{inst.due_date.isoformat()}",
                )
            elif inst.status in ("pending", "partial") and today <= inst.due_date <= soon_cutoff:
                label = "Due Today" if inst.due_date == today else f"Due on {inst.due_date.strftime('%d %b %Y')}"
                create_notification_once(
                    db,
                    title=f"Upcoming Repayment ({label}) — {loan.loan_code}",
                    message=f"{borrower_name} has installment #{inst.installment_number} ({label}).",
                    category="upcoming",
                    severity="warning",
                    loan_id=loan.id,
                    borrower_id=loan.borrower_id,
                    event_key=f"upcoming-{loan.id}-{inst.id}-{inst.due_date.isoformat()}",
                )
    db.commit()


def create_loan_with_schedule(
    db: Session,
    *,
    borrower: Borrower,
    principal_amount: Decimal,
    interest_rate_monthly: Decimal,
    interest_method: str,
    repayment_frequency: str,
    duration_count: int,
    issue_date: date,
    first_repayment_date: date,
    payment_due_day: int,
    custom_interval_days: int | None = None,
    custom_installment_amount: Decimal | None = None,
    processing_fee: Decimal = ZERO,
    notes: str | None = None,
    disclosure_text: str | None = None,
    parent_loan_id: int | None = None,
    created_by_user=None,
) -> Loan:
    sched = generate_repayment_schedule(
        principal_amount=principal_amount,
        monthly_rate_percent=interest_rate_monthly,
        duration_count=duration_count,
        interest_method=interest_method,
        repayment_frequency=repayment_frequency,
        first_repayment_date=first_repayment_date,
        payment_due_day=payment_due_day,
        custom_interval_days=custom_interval_days,
        custom_installment_amount=custom_installment_amount,
    )

    settings = db.query(AppSettings).first()
    default_disclosure = settings.legal_disclosure if settings else ""
    loan_code = next_code(db, Loan, "loan_code", "LN")

    loan = Loan(
        loan_code=loan_code,
        borrower_id=borrower.id,
        parent_loan_id=parent_loan_id,
        principal_amount=q2(principal_amount),
        interest_rate_monthly=Decimal(str(interest_rate_monthly)),
        interest_method=interest_method,
        repayment_frequency=repayment_frequency,
        custom_interval_days=custom_interval_days,
        duration_count=duration_count,
        installment_amount=sched.installment_amount,
        issue_date=issue_date,
        first_repayment_date=first_repayment_date,
        payment_due_day=payment_due_day,
        processing_fee=q2(processing_fee),
        status="active",
        notes=notes,
        disclosure_text=disclosure_text or default_disclosure,
        total_interest_expected=sched.total_interest,
        total_payable=sched.total_payable,
        remaining_principal=q2(principal_amount),
        principal_recovered=ZERO,
        interest_collected=ZERO,
        late_fees_collected=ZERO,
        created_by=created_by_user.id if created_by_user else None,
    )
    db.add(loan)
    db.flush()

    for row in sched.rows:
        inst = Installment(
            loan_id=loan.id,
            installment_number=row.installment_number,
            due_date=row.due_date,
            opening_principal=row.opening_principal,
            principal_due=row.principal_due,
            interest_due=row.interest_due,
            total_due=row.total_due,
            closing_principal=row.closing_principal,
            status="overdue" if row.due_date < date.today() else "pending",
        )
        db.add(inst)

    # Ledger entry for disbursement
    disb_code = next_code(db, LedgerEntry, "transaction_code", "TXN", pad=5)
    db.add(
        LedgerEntry(
            transaction_code=disb_code,
            borrower_id=borrower.id,
            loan_id=loan.id,
            entry_type="disbursement",
            transaction_date=issue_date,
            principal_amount=q2(principal_amount),
            interest_amount=ZERO,
            fee_amount=ZERO,
            total_amount=q2(principal_amount),
            payment_method="Bank Transfer",
            remaining_loan_balance=q2(principal_amount),
            description=f"Loan {loan_code} disbursed to {borrower.full_name} ({interest_method.title()} @ {interest_rate_monthly}%/mo)",
            status="completed",
            created_by=created_by_user.id if created_by_user else None,
        )
    )

    if q2(processing_fee) > ZERO:
        fee_code = next_code(db, LedgerEntry, "transaction_code", "TXN", pad=5)
        db.add(
            LedgerEntry(
                transaction_code=fee_code,
                borrower_id=borrower.id,
                loan_id=loan.id,
                entry_type="processing_fee",
                transaction_date=issue_date,
                principal_amount=ZERO,
                interest_amount=ZERO,
                fee_amount=q2(processing_fee),
                total_amount=q2(processing_fee),
                payment_method="Deducted/Paid",
                remaining_loan_balance=q2(principal_amount),
                description=f"Processing charges for Loan {loan_code}",
                status="completed",
                created_by=created_by_user.id if created_by_user else None,
            )
        )

    create_notification_once(
        db,
        title=f"New Loan Created — {loan_code}",
        message=f"Issued {q2(principal_amount)} to {borrower.full_name} for {duration_count} {repayment_frequency} installments.",
        category="loan_created",
        severity="info",
        loan_id=loan.id,
        borrower_id=borrower.id,
        event_key=f"loan-created-{loan.id}",
    )

    log_audit(
        db,
        created_by_user,
        "CREATE_LOAN",
        "loan",
        loan_code,
        f"Created loan {loan_code} for {borrower.full_name}, principal={principal_amount}, method={interest_method}",
    )
    db.flush()
    rebuild_loan_balances(loan)
    return loan


def record_payment_transaction(
    db: Session,
    *,
    loan: Loan,
    borrower: Borrower,
    payment_date: date,
    amount_received: Decimal,
    payment_method: str,
    principal_portion: Decimal,
    interest_portion: Decimal,
    late_fee: Decimal = ZERO,
    transaction_ref: str | None = None,
    remarks: str | None = None,
    entry_type: str = "repayment",
    recorded_by_user=None,
) -> Payment:
    amt = q2(amount_received)
    p_part = q2(principal_portion)
    i_part = q2(interest_portion)
    f_part = q2(late_fee)

    if q2(p_part + i_part + f_part) != amt:
        raise ValueError("principal_portion + interest_portion + late_fee must equal amount_received.")

    if p_part > q2(loan.remaining_principal):
        raise ValueError(f"Principal portion ({p_part}) cannot exceed remaining loan principal ({loan.remaining_principal}).")

    # Prevent duplicate payment entries
    if transaction_ref and transaction_ref.strip():
        dup = (
            db.query(Payment)
            .filter(
                Payment.loan_id == loan.id,
                Payment.transaction_ref == transaction_ref.strip(),
                Payment.is_reversed == False,
            )
            .first()
        )
        if dup:
            raise ValueError(f"Duplicate transaction reference '{transaction_ref}' already recorded on receipt {dup.receipt_number}.")
    else:
        same_day_dup = (
            db.query(Payment)
            .filter(
                Payment.loan_id == loan.id,
                Payment.payment_date == payment_date,
                Payment.amount_received == amt,
                Payment.payment_method == payment_method,
                Payment.is_reversed == False,
            )
            .first()
        )
        if same_day_dup and not remarks:
            raise ValueError(
                f"Potential duplicate payment detected ({same_day_dup.receipt_number} for same loan, date, and amount). Add remarks or a unique reference if intentional."
            )

    receipt_number = next_code(db, Payment, "receipt_number", "RCP", pad=5)
    pmt = Payment(
        receipt_number=receipt_number,
        loan_id=loan.id,
        borrower_id=borrower.id,
        payment_date=payment_date,
        amount_received=amt,
        payment_method=payment_method,
        transaction_ref=transaction_ref.strip() if transaction_ref else None,
        principal_portion=p_part,
        interest_portion=i_part,
        late_fee=f_part,
        remarks=remarks,
        recorded_by=recorded_by_user.id if recorded_by_user else None,
    )
    db.add(pmt)
    db.flush()

    db.refresh(loan)
    rebuild_loan_balances(loan)

    txn_code = next_code(db, LedgerEntry, "transaction_code", "TXN", pad=5)
    db.add(
        LedgerEntry(
            transaction_code=txn_code,
            borrower_id=borrower.id,
            loan_id=loan.id,
            payment_id=pmt.id,
            entry_type=entry_type,
            transaction_date=payment_date,
            principal_amount=p_part,
            interest_amount=i_part,
            fee_amount=f_part,
            total_amount=amt,
            payment_method=payment_method,
            remaining_loan_balance=q2(loan.remaining_principal),
            description=remarks or f"Payment {receipt_number} received via {payment_method}",
            status="completed",
            created_by=recorded_by_user.id if recorded_by_user else None,
        )
    )

    create_notification_once(
        db,
        title=f"Payment Recorded — {receipt_number}",
        message=f"Received {amt} from {borrower.full_name} for {loan.loan_code} ({payment_method}).",
        category="payment_recorded",
        severity="success",
        loan_id=loan.id,
        borrower_id=borrower.id,
        event_key=f"pmt-{pmt.id}",
    )

    if loan.status == "closed":
        create_notification_once(
            db,
            title=f"Loan Fully Repaid — {loan.loan_code}",
            message=f"{borrower.full_name} has completed full repayment of {loan.loan_code}.",
            category="loan_closed",
            severity="success",
            loan_id=loan.id,
            borrower_id=borrower.id,
            event_key=f"loan-closed-{loan.id}",
        )

    log_audit(
        db,
        recorded_by_user,
        "RECORD_PAYMENT",
        "payment",
        receipt_number,
        f"Recorded {amt} (P={p_part}, I={i_part}, Fee={f_part}) on {loan.loan_code}",
    )
    db.flush()
    return pmt
