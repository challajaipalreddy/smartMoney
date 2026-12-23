from datetime import date, timedelta
from decimal import Decimal
from sqlalchemy.orm import Session

from .finance import add_months_with_due_day
from .helpers import create_loan_with_schedule, next_code, record_payment_transaction, sync_loan_statuses_and_notifications
from .models import AppSettings, Borrower, Loan, User
from .security import encrypt_sensitive, hash_password, mask_id_number


def seed_initial_data(db: Session) -> None:
    if db.query(User).count() > 0:
        return

    settings = AppSettings(id=1)
    db.add(settings)

    admin = User(
        username="jaireddy",
        full_name="Jai Reddy (Owner)",
        email=None,
        role="admin",
        password_hash=hash_password("9390716973"),
        is_active=True,
    )
    db.add(admin)
    db.commit()


def seed_demo_portfolio(db: Session) -> None:
    seed_initial_data(db)
    if db.query(Borrower).count() > 0:
        return
    admin = db.query(User).filter(User.role == "admin").first()
    today = date.today()

    borrower_specs = [
        {
            "full_name": "Rajesh Sharma",
            "mobile": "9820411223",
            "alt_mobile": "9820411299",
            "address": "Shop 14, Dadar West Market, Mumbai 400028",
            "id_type": "PAN",
            "id_number": "ABCPS4821K",
            "date_registered": today - timedelta(days=210),
            "notes": "Textile wholesaler; pays ₹1,500 monthly interest on time.",
            "status": "active",
        },
        {
            "full_name": "Sunita Deshmukh",
            "mobile": "9765432109",
            "alt_mobile": None,
            "address": "B-204 Emerald Heights, Kothrud, Pune 411038",
            "id_type": "Aadhaar",
            "id_number": "648291047712",
            "date_registered": today - timedelta(days=185),
            "notes": "Boutique owner; reduced interest rate of 10%/mo.",
            "status": "active",
        },
        {
            "full_name": "Vikram Patel",
            "mobile": "9898765432",
            "alt_mobile": "9898765001",
            "address": "18 Navrangpura Complex, Ahmedabad 380009",
            "id_type": "PAN",
            "id_number": "BVPPT8832M",
            "date_registered": today - timedelta(days=150),
            "notes": "Hardware trader; currently overdue — follow up.",
            "status": "active",
        },
        {
            "full_name": "Meena Krishnan",
            "mobile": "9444123456",
            "alt_mobile": None,
            "address": "72 Anna Nagar East, Chennai 600102",
            "id_type": "Voter ID",
            "id_number": "TN09482716",
            "date_registered": today - timedelta(days=120),
            "notes": "Catering business; weekly interest collection.",
            "status": "active",
        },
        {
            "full_name": "Suresh Verma",
            "mobile": "9911223344",
            "alt_mobile": "9911223300",
            "address": "Plot 9, Civil Lines, Jaipur 302006",
            "id_type": "PAN",
            "id_number": "CDVPV1904R",
            "date_registered": today - timedelta(days=95),
            "notes": "Electronics shop; closed loan in full.",
            "status": "active",
        },
        {
            "full_name": "Kavita Joshi",
            "mobile": "9811998877",
            "alt_mobile": None,
            "address": "302 Saket Enclave, New Delhi 110017",
            "id_type": "Aadhaar",
            "id_number": "771234901188",
            "date_registered": today - timedelta(days=45),
            "notes": "Salon studio; fresh monthly interest-only loan.",
            "status": "active",
        },
    ]

    borrowers = []
    for spec in borrower_specs:
        b = Borrower(
            borrower_code=next_code(db, Borrower, "borrower_code", "BRW"),
            full_name=spec["full_name"],
            mobile=spec["mobile"],
            alt_mobile=spec["alt_mobile"],
            address=spec["address"],
            id_type=spec["id_type"],
            id_number_encrypted=encrypt_sensitive(spec["id_number"]),
            id_number_masked=mask_id_number(spec["id_number"]),
            date_registered=spec["date_registered"],
            notes=spec["notes"],
            status=spec["status"],
        )
        db.add(b)
        db.flush()
        borrowers.append(b)

    rajesh, sunita, vikram, meena, suresh, kavita = borrowers

    # Loan 1: Rajesh Sharma — ₹10,000 @ ₹1,500/mo (15%/mo) Interest-Only & Extend!
    # Paid 2 months of ₹1,500 interest (extended twice), 3rd month due TODAY!
    first_1 = add_months_with_due_day(today, -2, today.day)
    issue_1 = add_months_with_due_day(first_1, -1, today.day)
    loan1 = create_loan_with_schedule(
        db,
        borrower=rajesh,
        principal_amount=Decimal("10000.00"),
        interest_rate_monthly=Decimal("15.000"),
        interest_method="interest_only",
        repayment_frequency="monthly",
        duration_count=1,
        issue_date=issue_1,
        first_repayment_date=first_1,
        payment_due_day=first_1.day,
        notes="₹10,000 given at ₹1,500/month interest. Pays interest monthly to extend.",
        created_by_user=admin,
    )
    for m_idx in range(2):
        p_dt = add_months_with_due_day(first_1, m_idx, first_1.day)
        record_payment_transaction(
            db,
            loan=loan1,
            borrower=rajesh,
            payment_date=p_dt,
            amount_received=Decimal("1500.00"),
            payment_method="UPI",
            principal_portion=Decimal("0.00"),
            interest_portion=Decimal("1500.00"),
            transaction_ref=f"UPI-RJ-EXT-{m_idx + 1}",
            remarks="Paid monthly interest (₹1,500) & extended by 1 month",
            recorded_by_user=admin,
        )

    # Loan 2: Sunita Deshmukh — ₹50,000 @ 10%/mo (₹5,000/month — reduced rate for trusted person)
    # Paid 1 month interest + ₹10,000 principal (so remaining principal = ₹40,000, new monthly interest = ₹4,000), next due TOMORROW
    tomorrow = today + timedelta(days=1)
    first_2 = add_months_with_due_day(tomorrow, -1, tomorrow.day)
    issue_2 = add_months_with_due_day(first_2, -1, tomorrow.day)
    loan2 = create_loan_with_schedule(
        db,
        borrower=sunita,
        principal_amount=Decimal("50000.00"),
        interest_rate_monthly=Decimal("10.000"),
        interest_method="interest_only",
        repayment_frequency="monthly",
        duration_count=1,
        issue_date=issue_2,
        first_repayment_date=first_2,
        payment_due_day=first_2.day,
        notes="Reduced rate 10%/mo for regular customer.",
        created_by_user=admin,
    )
    record_payment_transaction(
        db,
        loan=loan2,
        borrower=sunita,
        payment_date=first_2,
        amount_received=Decimal("15000.00"),
        payment_method="Bank Transfer",
        principal_portion=Decimal("10000.00"),
        interest_portion=Decimal("5000.00"),
        transaction_ref="NEFT-SD-001",
        remarks="Paid ₹5,000 interest + ₹10,000 principal; remaining principal ₹40,000",
        recorded_by_user=admin,
    )

    # Loan 3: Vikram Patel — ₹30,000 @ 12%/mo (₹3,600/month) OVERDUE!
    first_3 = today - timedelta(days=18)
    issue_3 = first_3 - timedelta(days=30)
    create_loan_with_schedule(
        db,
        borrower=vikram,
        principal_amount=Decimal("30000.00"),
        interest_rate_monthly=Decimal("12.000"),
        interest_method="interest_only",
        repayment_frequency="monthly",
        duration_count=1,
        issue_date=issue_3,
        first_repayment_date=first_3,
        payment_due_day=first_3.day,
        notes="Overdue monthly interest — follow up.",
        created_by_user=admin,
    )

    # Loan 4: Meena Krishnan — Weekly loan ₹20,000 @ 12%/mo (₹2,400/mo -> ₹600/week!), 3 weeks extended, 4th due in 2 days
    first_4 = today + timedelta(days=2) - timedelta(weeks=3)
    issue_4 = first_4 - timedelta(days=7)
    loan4 = create_loan_with_schedule(
        db,
        borrower=meena,
        principal_amount=Decimal("20000.00"),
        interest_rate_monthly=Decimal("12.000"),
        interest_method="interest_only",
        repayment_frequency="weekly",
        duration_count=1,
        issue_date=issue_4,
        first_repayment_date=first_4,
        payment_due_day=first_4.day,
        notes="Weekly collection based on 12%/month (₹600/week).",
        created_by_user=admin,
    )
    for w_idx in range(3):
        p_dt = first_4 + timedelta(days=7 * w_idx)
        record_payment_transaction(
            db,
            loan=loan4,
            borrower=meena,
            payment_date=p_dt,
            amount_received=Decimal("600.00"),
            payment_method="UPI",
            principal_portion=Decimal("0.00"),
            interest_portion=Decimal("600.00"),
            transaction_ref=f"UPI-MK-W{w_idx + 1}",
            remarks="Paid weekly interest (₹600) & extended 1 week",
            recorded_by_user=admin,
        )

    # Loan 5: Suresh Verma — ₹25,000 @ 15%/mo (₹3,750/mo), paid full principal + interest -> CLOSED!
    first_5 = add_months_with_due_day(today, -1, 10)
    issue_5 = add_months_with_due_day(first_5, -1, 10)
    loan5 = create_loan_with_schedule(
        db,
        borrower=suresh,
        principal_amount=Decimal("25000.00"),
        interest_rate_monthly=Decimal("15.000"),
        interest_method="interest_only",
        repayment_frequency="monthly",
        duration_count=1,
        issue_date=issue_5,
        first_repayment_date=first_5,
        payment_due_day=10,
        notes="Paid in full with interest.",
        created_by_user=admin,
    )
    record_payment_transaction(
        db,
        loan=loan5,
        borrower=suresh,
        payment_date=first_5,
        amount_received=Decimal("28750.00"),
        payment_method="Bank Transfer",
        principal_portion=Decimal("25000.00"),
        interest_portion=Decimal("3750.00"),
        transaction_ref="IMPS-SV-CLOSE",
        remarks="Full principal + 1 month interest settled",
        recorded_by_user=admin,
    )

    # Loan 6: Kavita Joshi — ₹40,000 Fixed Installment (4 months @ 10%/mo), 1 paid
    first_6 = add_months_with_due_day(today, -1, 5)
    issue_6 = add_months_with_due_day(first_6, -1, 5)
    loan6 = create_loan_with_schedule(
        db,
        borrower=kavita,
        principal_amount=Decimal("40000.00"),
        interest_rate_monthly=Decimal("10.000"),
        interest_method="flat",
        repayment_frequency="monthly",
        duration_count=4,
        issue_date=issue_6,
        first_repayment_date=first_6,
        payment_due_day=5,
        notes="4 monthly installments of ₹14,000.",
        created_by_user=admin,
    )
    inst0 = sorted(loan6.installments, key=lambda x: x.installment_number)[0]
    record_payment_transaction(
        db,
        loan=loan6,
        borrower=kavita,
        payment_date=first_6,
        amount_received=inst0.total_due,
        payment_method="UPI",
        principal_portion=inst0.principal_due,
        interest_portion=inst0.interest_due,
        transaction_ref="UPI-KJ-001",
        remarks="Installment #1 paid",
        recorded_by_user=admin,
    )

    db.commit()
    sync_loan_statuses_and_notifications(db)
