from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from ..database import get_db
from ..exports import generate_excel_workbook, generate_table_pdf
from ..finance import ZERO, q2
from ..models import AppSettings, Borrower, Installment, LedgerEntry, Loan, Payment, User
from ..security import get_current_user

router = APIRouter(prefix="/api", tags=["ledger-reports"])


def _query_ledger(
    db: Session,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    borrower_id: Optional[int] = None,
    loan_id: Optional[int] = None,
    entry_type: Optional[str] = None,
    status: Optional[str] = None,
):
    q = db.query(LedgerEntry)
    if start_date:
        q = q.filter(LedgerEntry.transaction_date >= start_date)
    if end_date:
        q = q.filter(LedgerEntry.transaction_date <= end_date)
    if borrower_id:
        q = q.filter(LedgerEntry.borrower_id == borrower_id)
    if loan_id:
        q = q.filter(LedgerEntry.loan_id == loan_id)
    if entry_type and entry_type != "all":
        q = q.filter(LedgerEntry.entry_type == entry_type)
    if status and status != "all":
        q = q.filter(LedgerEntry.status == status)

    entries = q.order_by(LedgerEntry.transaction_date.desc(), LedgerEntry.id.desc()).all()
    b_map = {b.id: b for b in db.query(Borrower).all()}
    l_map = {l.id: l for l in db.query(Loan).all()}

    return [
        {
            "id": e.id,
            "transaction_code": e.transaction_code,
            "borrower_id": e.borrower_id,
            "borrower_name": b_map[e.borrower_id].full_name if e.borrower_id in b_map else "-",
            "loan_id": e.loan_id,
            "loan_code": l_map[e.loan_id].loan_code if e.loan_id in l_map else "-",
            "entry_type": e.entry_type,
            "transaction_date": e.transaction_date.isoformat(),
            "principal_amount": float(e.principal_amount),
            "interest_amount": float(e.interest_amount),
            "fee_amount": float(e.fee_amount),
            "total_amount": float(e.total_amount),
            "payment_method": e.payment_method or "-",
            "remaining_loan_balance": float(e.remaining_loan_balance),
            "description": e.description or "",
            "status": e.status,
        }
        for e in entries
    ]


@router.get("/ledger")
def get_ledger(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    borrower_id: Optional[int] = Query(default=None),
    loan_id: Optional[int] = Query(default=None),
    entry_type: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _query_ledger(db, start_date, end_date, borrower_id, loan_id, entry_type, status)


@router.get("/ledger/export.pdf")
def export_ledger_pdf(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    borrower_id: Optional[int] = Query(default=None),
    loan_id: Optional[int] = Query(default=None),
    entry_type: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows_data = _query_ledger(db, start_date, end_date, borrower_id, loan_id, entry_type, status)
    settings = db.query(AppSettings).first()
    sym = settings.currency_symbol if settings else "₹"
    biz = settings.business_name if settings else "SmartMoney Capital"
    prefix = "Rs. " if sym == "₹" else f"{sym} "

    headers = ["Txn ID", "Date", "Borrower", "Loan ID", "Type", "Principal", "Interest", "Total", "Method", "Bal", "Status"]
    rows = [
        [
            r["transaction_code"],
            r["transaction_date"],
            r["borrower_name"],
            r["loan_code"],
            r["entry_type"].replace("_", " ").title(),
            f"{prefix}{r['principal_amount']:,.2f}",
            f"{prefix}{r['interest_amount']:,.2f}",
            f"{prefix}{r['total_amount']:,.2f}",
            r["payment_method"],
            f"{prefix}{r['remaining_loan_balance']:,.2f}",
            r["status"].upper(),
        ]
        for r in rows_data
    ]
    pdf = generate_table_pdf(
        title="Financial Ledger",
        subtitle=f"Total Entries: {len(rows_data)}",
        headers=headers,
        rows=rows or [["-", "-", "-", "-", "-", "0.00", "0.00", "0.00", "-", "0.00", "-"]],
        business_name=biz,
        landscape_mode=True,
    )
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="smartmoney_ledger.pdf"'},
    )


@router.get("/ledger/export.xlsx")
def export_ledger_excel(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    borrower_id: Optional[int] = Query(default=None),
    loan_id: Optional[int] = Query(default=None),
    entry_type: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows_data = _query_ledger(db, start_date, end_date, borrower_id, loan_id, entry_type, status)
    headers = [
        "Transaction ID",
        "Date",
        "Borrower",
        "Loan ID",
        "Type",
        "Principal",
        "Interest",
        "Fee",
        "Total",
        "Method",
        "Remaining Balance",
        "Status",
        "Description",
    ]
    rows = [
        [
            r["transaction_code"],
            r["transaction_date"],
            r["borrower_name"],
            r["loan_code"],
            r["entry_type"],
            r["principal_amount"],
            r["interest_amount"],
            r["fee_amount"],
            r["total_amount"],
            r["payment_method"],
            r["remaining_loan_balance"],
            r["status"],
            r["description"],
        ]
        for r in rows_data
    ]
    xlsx = generate_excel_workbook("Financial Ledger", headers, rows)
    return Response(
        content=xlsx,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="smartmoney_ledger.xlsx"'},
    )


def _build_report(
    db: Session,
    report_type: str,
    start_date: Optional[date],
    end_date: Optional[date],
) -> dict:
    today = date.today()
    s_dt = start_date or (today - timedelta(days=365))
    e_dt = end_date or today

    pmts = (
        db.query(Payment)
        .filter(Payment.is_reversed == False, Payment.payment_date >= s_dt, Payment.payment_date <= e_dt)
        .order_by(Payment.payment_date.desc())
        .all()
    )
    loans = db.query(Loan).all()
    borrowers = db.query(Borrower).all()

    if report_type in ("daily_collection", "weekly_collection", "monthly_collection", "yearly_collection"):
        grouped = defaultdict(lambda: {"count": 0, "principal": ZERO, "interest": ZERO, "late_fee": ZERO, "total": ZERO})
        for p in pmts:
            if report_type == "daily_collection":
                key = p.payment_date.isoformat()
            elif report_type == "weekly_collection":
                iso = p.payment_date.isocalendar()
                key = f"{iso.year}-W{iso.week:02d}"
            elif report_type == "monthly_collection":
                key = p.payment_date.strftime("%Y-%m")
            else:
                key = str(p.payment_date.year)
            grouped[key]["count"] += 1
            grouped[key]["principal"] = q2(grouped[key]["principal"] + Decimal(p.principal_portion))
            grouped[key]["interest"] = q2(grouped[key]["interest"] + Decimal(p.interest_portion))
            grouped[key]["late_fee"] = q2(grouped[key]["late_fee"] + Decimal(p.late_fee))
            grouped[key]["total"] = q2(grouped[key]["total"] + Decimal(p.amount_received))

        title_map = {
            "daily_collection": "Daily Collection Report",
            "weekly_collection": "Weekly Collection Report",
            "monthly_collection": "Monthly Collection Report",
            "yearly_collection": "Yearly Collection Report",
        }
        rows = [
            [
                k,
                v["count"],
                float(v["principal"]),
                float(v["interest"]),
                float(v["late_fee"]),
                float(v["total"]),
            ]
            for k, v in sorted(grouped.items(), reverse=True)
        ]
        return {
            "title": title_map[report_type],
            "headers": ["Period", "Payments Count", "Principal Recovered", "Interest Collected", "Late Fees", "Total Collected"],
            "rows": rows,
            "summary": {
                "total_collected": float(q2(sum((v["total"] for v in grouped.values()), ZERO))),
                "total_principal": float(q2(sum((v["principal"] for v in grouped.values()), ZERO))),
                "total_interest": float(q2(sum((v["interest"] for v in grouped.values()), ZERO))),
            },
        }

    if report_type == "borrower_outstanding":
        rows = []
        tot_out = ZERO
        for b in borrowers:
            b_loans = [l for l in b.loans]
            borrowed = q2(sum((Decimal(l.principal_amount) for l in b_loans), ZERO))
            recovered = q2(sum((Decimal(l.principal_recovered) for l in b_loans), ZERO))
            int_paid = q2(sum((Decimal(l.interest_collected) for l in b_loans), ZERO))
            outstanding = q2(sum((Decimal(l.remaining_principal) for l in b_loans if l.status != "closed"), ZERO))
            tot_out = q2(tot_out + outstanding)
            rows.append([b.borrower_code, b.full_name, b.mobile, len(b_loans), float(borrowed), float(recovered), float(int_paid), float(outstanding)])
        return {
            "title": "Borrower-wise Outstanding Report",
            "headers": ["Borrower ID", "Name", "Mobile", "Loans", "Total Borrowed", "Principal Repaid", "Interest Paid", "Outstanding Principal"],
            "rows": rows,
            "summary": {"total_outstanding_principal": float(tot_out)},
        }

    if report_type == "loan_outstanding":
        rows = []
        tot_out = ZERO
        for l in loans:
            pending_int = q2(
                sum(
                    (max(ZERO, q2(Decimal(i.interest_due) - Decimal(i.interest_paid))) for i in l.installments if i.status != "paid"),
                    ZERO,
                )
            )
            if l.status != "closed":
                tot_out = q2(tot_out + Decimal(l.remaining_principal))
            rows.append([
                l.loan_code,
                l.borrower.full_name if l.borrower else "-",
                l.issue_date.isoformat(),
                l.interest_method.title(),
                float(l.principal_amount),
                float(l.principal_recovered),
                float(l.remaining_principal),
                float(pending_int),
                l.status.upper(),
            ])
        return {
            "title": "Loan-wise Outstanding Report",
            "headers": ["Loan ID", "Borrower", "Issue Date", "Method", "Principal", "Recovered", "Remaining Principal", "Pending Interest", "Status"],
            "rows": rows,
            "summary": {"total_outstanding_principal": float(tot_out)},
        }

    if report_type == "interest_income":
        rows = [
            [
                p.payment_date.isoformat(),
                p.receipt_number,
                p.borrower.full_name if p.borrower else "-",
                p.loan.loan_code if p.loan else "-",
                p.payment_method,
                float(p.interest_portion),
                float(p.late_fee),
                float(q2(Decimal(p.interest_portion) + Decimal(p.late_fee))),
            ]
            for p in pmts
            if Decimal(p.interest_portion) > ZERO or Decimal(p.late_fee) > ZERO
        ]
        tot_int = q2(sum((Decimal(p.interest_portion) for p in pmts), ZERO))
        return {
            "title": "Interest Income Report",
            "headers": ["Date", "Receipt #", "Borrower", "Loan ID", "Method", "Interest Earned", "Late Fees", "Total Income"],
            "rows": rows,
            "summary": {"total_interest_earned": float(tot_int)},
        }

    if report_type == "principal_recovery":
        rows = [
            [
                p.payment_date.isoformat(),
                p.receipt_number,
                p.borrower.full_name if p.borrower else "-",
                p.loan.loan_code if p.loan else "-",
                float(p.principal_portion),
                float(p.loan.remaining_principal) if p.loan else 0.0,
            ]
            for p in pmts
            if Decimal(p.principal_portion) > ZERO
        ]
        tot_pr = q2(sum((Decimal(p.principal_portion) for p in pmts), ZERO))
        return {
            "title": "Principal Recovery Report",
            "headers": ["Date", "Receipt #", "Borrower", "Loan ID", "Principal Recovered", "Loan Balance After"],
            "rows": rows,
            "summary": {"total_principal_recovered": float(tot_pr)},
        }

    if report_type == "overdue_payments":
        overdue_insts = (
            db.query(Installment)
            .join(Loan)
            .filter(Loan.status.in_(["active", "overdue"]), Installment.status == "overdue")
            .order_by(Installment.due_date.asc())
            .all()
        )
        rows = []
        tot_overdue = ZERO
        for i in overdue_insts:
            rem_p = max(ZERO, q2(Decimal(i.principal_due) - Decimal(i.principal_paid)))
            rem_i = max(ZERO, q2(Decimal(i.interest_due) - Decimal(i.interest_paid)))
            rem = q2(rem_p + rem_i)
            tot_overdue = q2(tot_overdue + rem)
            days_late = (today - i.due_date).days
            rows.append([
                i.loan.loan_code,
                i.loan.borrower.full_name if i.loan.borrower else "-",
                i.loan.borrower.mobile if i.loan.borrower else "-",
                i.installment_number,
                i.due_date.isoformat(),
                days_late,
                float(rem_p),
                float(rem_i),
                float(rem),
            ])
        return {
            "title": "Overdue Payment Report",
            "headers": ["Loan ID", "Borrower", "Mobile", "Inst #", "Due Date", "Days Late", "Principal Due", "Interest Due", "Total Overdue"],
            "rows": rows,
            "summary": {"total_overdue_amount": float(tot_overdue), "overdue_installments": len(rows)},
        }

    if report_type == "cash_flow":
        entries = (
            db.query(LedgerEntry)
            .filter(LedgerEntry.transaction_date >= s_dt, LedgerEntry.transaction_date <= e_dt, LedgerEntry.status == "completed")
            .order_by(LedgerEntry.transaction_date.asc(), LedgerEntry.id.asc())
            .all()
        )
        b_map = {b.id: b.full_name for b in borrowers}
        l_map = {l.id: l.loan_code for l in loans}
        total_outflow = ZERO
        total_inflow = ZERO
        rows = []
        for e in entries:
            if e.entry_type == "disbursement":
                outflow = Decimal(e.total_amount)
                inflow = ZERO
            elif e.entry_type == "reversal":
                outflow = abs(Decimal(e.total_amount))
                inflow = ZERO
            else:
                outflow = ZERO
                inflow = Decimal(e.total_amount)
            total_outflow = q2(total_outflow + outflow)
            total_inflow = q2(total_inflow + inflow)
            rows.append([
                e.transaction_date.isoformat(),
                e.transaction_code,
                e.entry_type.replace("_", " ").title(),
                b_map.get(e.borrower_id, "-"),
                l_map.get(e.loan_id, "-"),
                float(inflow),
                float(outflow),
            ])
        return {
            "title": "Cash Flow Report",
            "headers": ["Date", "Txn ID", "Type", "Borrower", "Loan ID", "Cash Inflow (+)", "Cash Outflow (-)"],
            "rows": rows,
            "summary": {
                "total_inflow": float(total_inflow),
                "total_outflow": float(total_outflow),
                "net_cash_flow": float(q2(total_inflow - total_outflow)),
            },
        }

    raise HTTPException(status_code=404, detail=f"Unknown report type: {report_type}")


@router.get("/reports/{report_type}")
def get_report(
    report_type: str,
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _build_report(db, report_type, start_date, end_date)


@router.get("/reports/{report_type}/export.pdf")
def export_report_pdf(
    report_type: str,
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rep = _build_report(db, report_type, start_date, end_date)
    settings = db.query(AppSettings).first()
    biz = settings.business_name if settings else "SmartMoney Capital"
    str_rows = [[f"{c:,.2f}" if isinstance(c, float) else str(c) for c in r] for r in rep["rows"]]
    pdf = generate_table_pdf(
        title=rep["title"],
        subtitle=f"Rows: {len(str_rows)}",
        headers=rep["headers"],
        rows=str_rows or [["-" for _ in rep["headers"]]],
        business_name=biz,
        landscape_mode=True,
    )
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{report_type}.pdf"'},
    )


@router.get("/reports/{report_type}/export.xlsx")
def export_report_excel(
    report_type: str,
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rep = _build_report(db, report_type, start_date, end_date)
    xlsx = generate_excel_workbook(rep["title"], rep["headers"], rep["rows"])
    return Response(
        content=xlsx,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{report_type}.xlsx"'},
    )
