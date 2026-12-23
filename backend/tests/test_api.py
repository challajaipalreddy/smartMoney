from datetime import date, timedelta
from decimal import Decimal
from fastapi.testclient import TestClient
import pytest

from app.database import Base, SessionLocal, engine
from app.finance import generate_repayment_schedule
from app.main import app
from app.seed import seed_demo_portfolio


@pytest.fixture(scope="module")
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_demo_portfolio(db)
    finally:
        db.close()
    with TestClient(app) as c:
        yield c


def _login(client: TestClient, username: str, password: str) -> dict:
    r = client.post("/api/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, r.text
    token = r.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_finance_flat_and_reducing_math():
    flat = generate_repayment_schedule(
        principal_amount=Decimal("100000"),
        monthly_rate_percent=Decimal("2.0"),
        duration_count=10,
        interest_method="flat",
        repayment_frequency="monthly",
        first_repayment_date=date(2026, 1, 5),
        payment_due_day=5,
    )
    assert flat.period_interest_first == Decimal("2000.00")
    assert flat.total_interest == Decimal("20000.00")
    assert flat.total_payable == Decimal("120000.00")
    assert flat.rows[-1].closing_principal == Decimal("0.00")

    reducing = generate_repayment_schedule(
        principal_amount=Decimal("100000"),
        monthly_rate_percent=Decimal("2.0"),
        duration_count=10,
        interest_method="reducing",
        repayment_frequency="monthly",
        first_repayment_date=date(2026, 1, 5),
        payment_due_day=5,
    )
    assert reducing.period_interest_first == Decimal("2000.00")
    assert reducing.total_interest < flat.total_interest
    assert reducing.rows[-1].closing_principal == Decimal("0.00")

    custom = generate_repayment_schedule(
        principal_amount=Decimal("50000"),
        monthly_rate_percent=Decimal("2.0"),
        duration_count=5,
        interest_method="reducing",
        repayment_frequency="monthly",
        first_repayment_date=date(2026, 1, 5),
        payment_due_day=5,
        custom_installment_amount=Decimal("12000"),
    )
    assert custom.installment_amount == Decimal("12000.00")
    assert custom.rows[-1].closing_principal == Decimal("0.00")


def test_rbac_and_dashboard_and_exports(client: TestClient):
    admin_hdr = _login(client, "jaireddy", "9390716973")

    # Create a test accountant user to verify RBAC enforcement
    client.post(
        "/api/users",
        headers=admin_hdr,
        json={
            "username": "test_acct",
            "full_name": "Test Accountant",
            "role": "accountant",
            "password": "AcctPass123",
        },
    )
    acct_hdr = _login(client, "test_acct", "AcctPass123")

    # Accountant cannot create borrower or change settings
    r_forbidden = client.post(
        "/api/borrowers",
        headers=acct_hdr,
        json={"full_name": "Test Forbidden", "mobile": "9999988888"},
    )
    assert r_forbidden.status_code == 403

    r_dash = client.get("/api/dashboard", headers=admin_hdr)
    assert r_dash.status_code == 200
    cards = r_dash.json()["cards"]
    assert cards["total_borrowers"] >= 6
    assert cards["total_capital_invested"] > 0
    assert len(r_dash.json()["charts"]) == 7

    # Create borrower + loan + payment + duplicate protection + reversal
    b_res = client.post(
        "/api/borrowers",
        headers=admin_hdr,
        json={
            "full_name": "Test Borrower",
            "mobile": "9123456789",
            "id_type": "PAN",
            "id_number": "ABCDE1234F",
        },
    )
    assert b_res.status_code == 201
    b_data = b_res.json()
    assert b_data["id_number_masked"] == "******234F"

    issue_dt = date.today() - timedelta(days=30)
    first_dt = date.today()
    loan_res = client.post(
        "/api/loans",
        headers=admin_hdr,
        json={
            "borrower_id": b_data["id"],
            "principal_amount": 50000,
            "interest_rate_monthly": 2.0,
            "duration_count": 5,
            "interest_method": "flat",
            "repayment_frequency": "monthly",
            "issue_date": issue_dt.isoformat(),
            "first_repayment_date": first_dt.isoformat(),
            "payment_due_day": first_dt.day,
            "processing_fee": 500,
        },
    )
    assert loan_res.status_code == 201
    loan = loan_res.json()
    assert loan["remaining_principal"] == 50000.0

    # Record payment
    pmt_res = client.post(
        "/api/payments",
        headers=acct_hdr,
        json={
            "borrower_id": b_data["id"],
            "loan_id": loan["id"],
            "payment_date": date.today().isoformat(),
            "amount_received": 11000,
            "payment_method": "UPI",
            "transaction_ref": "TEST-REF-001",
            "principal_portion": 10000,
            "interest_portion": 1000,
            "late_fee": 0,
        },
    )
    assert pmt_res.status_code == 201
    pmt = pmt_res.json()
    assert pmt["remaining_principal"] == 40000.0

    # Duplicate ref blocked
    dup_res = client.post(
        "/api/payments",
        headers=acct_hdr,
        json={
            "borrower_id": b_data["id"],
            "loan_id": loan["id"],
            "payment_date": date.today().isoformat(),
            "amount_received": 11000,
            "payment_method": "UPI",
            "transaction_ref": "TEST-REF-001",
            "principal_portion": 10000,
            "interest_portion": 1000,
            "late_fee": 0,
        },
    )
    assert dup_res.status_code == 400

    # PDF Receipt
    pdf_r = client.get(f"/api/payments/{pmt['id']}/receipt.pdf", headers=admin_hdr)
    assert pdf_r.status_code == 200
    assert pdf_r.content[:4] == b"%PDF"

    # Accountant cannot reverse; Admin can reverse
    assert client.post(f"/api/payments/{pmt['id']}/reverse", headers=acct_hdr, json={"reason": "Mistake"}).status_code == 403
    rev_r = client.post(f"/api/payments/{pmt['id']}/reverse", headers=admin_hdr, json={"reason": "Entered on wrong loan"})
    assert rev_r.status_code == 200
    assert rev_r.json()["is_reversed"] is True
    assert rev_r.json()["remaining_principal"] == 50000.0

    # Early closure
    quote = client.get(f"/api/loans/{loan['id']}/early-closure-quote", headers=admin_hdr)
    assert quote.status_code == 200
    close_r = client.post(
        f"/api/loans/{loan['id']}/early-close",
        headers=admin_hdr,
        json={"closure_date": date.today().isoformat(), "payment_method": "Bank Transfer", "transaction_ref": "CLOSE-001"},
    )
    assert close_r.status_code == 200
    assert close_r.json()["loan"]["status"] == "closed"

    # All 10 reports + PDF/Excel exports
    report_types = [
        "daily_collection",
        "weekly_collection",
        "monthly_collection",
        "yearly_collection",
        "borrower_outstanding",
        "loan_outstanding",
        "interest_income",
        "principal_recovery",
        "overdue_payments",
        "cash_flow",
    ]
    for rt in report_types:
        r_rep = client.get(f"/api/reports/{rt}", headers=admin_hdr)
        assert r_rep.status_code == 200, rt
    assert client.get("/api/reports/cash_flow/export.pdf", headers=admin_hdr).content[:4] == b"%PDF"
    assert client.get("/api/reports/cash_flow/export.xlsx", headers=admin_hdr).status_code == 200
    assert client.get("/api/ledger/export.xlsx", headers=admin_hdr).status_code == 200
    assert client.get("/api/backup/export", headers=admin_hdr).status_code == 200


def test_interest_only_extend_and_weekly_auto_calc(client: TestClient):
    admin_hdr = _login(client, "jaireddy", "9390716973")

    # Weekly calculator check: ₹10,000 @ 15%/mo (₹1,500/mo) -> ₹375/week
    calc = client.post(
        "/api/calculator/compute",
        headers=admin_hdr,
        json={
            "principal_amount": 10000,
            "interest_rate_monthly": 15,
            "duration_count": 1,
            "interest_method": "interest_only",
            "repayment_frequency": "weekly",
        },
    )
    assert calc.status_code == 200
    sel = calc.json()["selected"]
    assert sel["monthly_interest"] == 1500.0
    assert sel["weekly_interest"] == 375.0
    assert sel["full_payoff_1_month"] == 11500.0
    assert sel["full_payoff_1_week"] == 10375.0

    # Create borrower + ₹10,000 @ ₹1,500/month interest-only loan
    b = client.post(
        "/api/borrowers",
        headers=admin_hdr,
        json={"full_name": "Ramesh Kumar", "mobile": "9811122233"},
    ).json()

    issue_dt = date.today() - timedelta(days=30)
    due_1 = date.today()
    loan = client.post(
        "/api/loans",
        headers=admin_hdr,
        json={
            "borrower_id": b["id"],
            "principal_amount": 10000,
            "interest_rate_monthly": 15,
            "duration_count": 1,
            "interest_method": "interest_only",
            "repayment_frequency": "monthly",
            "issue_date": issue_dt.isoformat(),
            "first_repayment_date": due_1.isoformat(),
            "payment_due_day": due_1.day,
        },
    ).json()
    assert loan["current_period_interest"] == 1500.0
    assert loan["full_payoff_amount"] == 11500.0

    # Pay ₹1,500 interest only -> extends by 1 month, remaining principal stays ₹10,000
    p1 = client.post(
        "/api/payments",
        headers=admin_hdr,
        json={
            "borrower_id": b["id"],
            "loan_id": loan["id"],
            "payment_date": due_1.isoformat(),
            "amount_received": 1500,
            "payment_method": "UPI",
            "principal_portion": 0,
            "interest_portion": 1500,
            "late_fee": 0,
            "remarks": "Extend 1 month",
        },
    )
    assert p1.status_code == 201
    detail1 = client.get(f"/api/loans/{loan['id']}", headers=admin_hdr).json()
    assert detail1["status"] == "active"
    assert detail1["remaining_principal"] == 10000.0
    assert len(detail1["installments"]) == 2
    assert detail1["current_period_interest"] == 1500.0

    # Pay ₹1,500 interest + ₹5,000 principal -> remaining drops to ₹5,000 and next interest drops to ₹750!
    p2 = client.post(
        "/api/payments",
        headers=admin_hdr,
        json={
            "borrower_id": b["id"],
            "loan_id": loan["id"],
            "payment_date": due_1.isoformat(),
            "amount_received": 6500,
            "payment_method": "Cash",
            "principal_portion": 5000,
            "interest_portion": 1500,
            "late_fee": 0,
            "remarks": "Partial principal + interest",
        },
    )
    assert p2.status_code == 201
    detail2 = client.get(f"/api/loans/{loan['id']}", headers=admin_hdr).json()
    assert detail2["remaining_principal"] == 5000.0
    assert detail2["current_period_interest"] == 750.0

    # Reset all data works cleanly and clears borrowers/loans while keeping jaireddy
    reset_res = client.post("/api/backup/reset-all", headers=admin_hdr)
    assert reset_res.status_code == 200
    assert client.get("/api/borrowers", headers=admin_hdr).json() == []
    assert client.get("/api/loans", headers=admin_hdr).json() == []

    # Old loan entry with past_periods_paid=2
    b_old = client.post(
        "/api/borrowers",
        headers=admin_hdr,
        json={"full_name": "Old Borrower", "mobile": "9000011111"},
    ).json()
    old_issue = date.today() - timedelta(days=90)
    old_first = date.today() - timedelta(days=60)
    old_loan = client.post(
        "/api/loans",
        headers=admin_hdr,
        json={
            "borrower_id": b_old["id"],
            "principal_amount": 10000,
            "interest_rate_monthly": 15,
            "duration_count": 1,
            "interest_method": "interest_only",
            "repayment_frequency": "monthly",
            "issue_date": old_issue.isoformat(),
            "first_repayment_date": old_first.isoformat(),
            "payment_due_day": old_first.day,
            "past_periods_paid": 2,
            "past_payment_method": "Cash",
        },
    ).json()
    assert old_loan["interest_collected"] == 3000.0
    assert old_loan["remaining_principal"] == 10000.0
    assert old_loan["status"] in ("active", "overdue")

