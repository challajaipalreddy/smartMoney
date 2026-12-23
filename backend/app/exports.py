from io import BytesIO
from datetime import datetime
from typing import List, Sequence
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


NAVY = colors.HexColor("#0F172A")
SLATE = colors.HexColor("#475569")
LIGHT_BG = colors.HexColor("#F8FAFC")
BORDER = colors.HexColor("#CBD5E1")
EMERALD = colors.HexColor("#059669")


def _pdf_currency_label(symbol: str) -> str:
    # ReportLab standard Helvetica does not render ₹ glyph reliably; map ₹ -> INR / Rs.
    if symbol == "₹":
        return "Rs. "
    return f"{symbol} "


def _fmt_money(amount, symbol: str = "₹") -> str:
    prefix = _pdf_currency_label(symbol)
    return f"{prefix}{float(amount):,.2f}"


def generate_table_pdf(
    title: str,
    subtitle: str,
    headers: Sequence[str],
    rows: Sequence[Sequence[str]],
    business_name: str = "SmartMoney Capital",
    footer_note: str = "",
    landscape_mode: bool = True,
) -> bytes:
    buf = BytesIO()
    pagesize = landscape(A4) if landscape_mode else A4
    doc = SimpleDocTemplate(
        buf,
        pagesize=pagesize,
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("SMTitle", parent=styles["Heading1"], fontSize=16, textColor=NAVY, spaceAfter=4)
    sub_style = ParagraphStyle("SMSub", parent=styles["Normal"], fontSize=9, textColor=SLATE, spaceAfter=10)
    cell_style = ParagraphStyle("SMCell", parent=styles["Normal"], fontSize=8, textColor=NAVY, leading=10)
    hdr_style = ParagraphStyle("SMHdr", parent=styles["Normal"], fontSize=8, textColor=colors.white, fontName="Helvetica-Bold")

    elements = [
        Paragraph(f"{business_name} — {title}", title_style),
        Paragraph(f"{subtitle} | Generated on {datetime.now().strftime('%d %b %Y, %I:%M %p')}", sub_style),
    ]

    table_data = [[Paragraph(str(h), hdr_style) for h in headers]]
    for row in rows:
        table_data.append([Paragraph(str(c), cell_style) for c in row])

    col_count = max(1, len(headers))
    avail_width = pagesize[0] - 28 * mm
    col_widths = [avail_width / col_count] * col_count

    tbl = Table(table_data, colWidths=col_widths, repeatRows=1)
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT_BG]),
                ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(tbl)

    if footer_note:
        elements.append(Spacer(1, 10))
        elements.append(Paragraph(footer_note, sub_style))

    doc.build(elements)
    return buf.getvalue()


def generate_receipt_pdf(payment, loan, borrower, settings) -> bytes:
    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=18 * mm, bottomMargin=18 * mm)
    styles = getSampleStyleSheet()
    symbol = settings.currency_symbol if settings else "₹"
    biz = settings.business_name if settings else "SmartMoney Capital"
    lender = settings.lender_name if settings else "Money Lender"
    phone = settings.lender_phone if settings else ""
    addr = settings.lender_address if settings else ""

    h1 = ParagraphStyle("H1", parent=styles["Heading1"], fontSize=18, textColor=NAVY, spaceAfter=2)
    muted = ParagraphStyle("Muted", parent=styles["Normal"], fontSize=9, textColor=SLATE, spaceAfter=2)
    section = ParagraphStyle("Sec", parent=styles["Heading3"], fontSize=11, textColor=NAVY, spaceBefore=10, spaceAfter=4)

    status_label = "REVERSED RECEIPT" if payment.is_reversed else "OFFICIAL PAYMENT RECEIPT"

    elements = [
        Paragraph(biz, h1),
        Paragraph(f"{lender} | {phone} | {addr}", muted),
        Spacer(1, 8),
        Paragraph(f"<b>{status_label}</b>", ParagraphStyle("Banner", parent=styles["Normal"], fontSize=12, textColor=EMERALD if not payment.is_reversed else colors.red)),
        Spacer(1, 8),
    ]

    info_rows = [
        ["Receipt Number", payment.receipt_number, "Payment Date", payment.payment_date.strftime("%d %b %Y")],
        ["Borrower Name", borrower.full_name, "Borrower ID", borrower.borrower_code],
        ["Mobile", borrower.mobile, "Loan ID", loan.loan_code],
        ["Payment Method", payment.payment_method, "Transaction Ref", payment.transaction_ref or "N/A"],
    ]
    info_tbl = Table(info_rows, colWidths=[35 * mm, 52 * mm, 35 * mm, 52 * mm])
    info_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), LIGHT_BG),
                ("BACKGROUND", (2, 0), (2, -1), LIGHT_BG),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(info_tbl)
    elements.append(Paragraph("Payment Breakdown", section))

    amt_rows = [
        ["Component", "Amount"],
        ["Principal Portion Recovered", _fmt_money(payment.principal_portion, symbol)],
        ["Interest Portion Collected", _fmt_money(payment.interest_portion, symbol)],
        ["Late Fee / Charges", _fmt_money(payment.late_fee, symbol)],
        ["Total Amount Received", _fmt_money(payment.amount_received, symbol)],
    ]
    amt_tbl = Table(amt_rows, colWidths=[114 * mm, 60 * mm])
    amt_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("BACKGROUND", (0, -1), (-1, -1), LIGHT_BG),
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("PADDING", (0, 0), (-1, -1), 7),
            ]
        )
    )
    elements.append(amt_tbl)

    elements.append(Paragraph("Updated Loan Summary", section))
    summary_rows = [
        ["Original Loan Principal", _fmt_money(loan.principal_amount, symbol), "Remaining Principal", _fmt_money(loan.remaining_principal, symbol)],
        ["Total Principal Recovered", _fmt_money(loan.principal_recovered, symbol), "Total Interest Collected", _fmt_money(loan.interest_collected, symbol)],
        ["Loan Status", loan.status.upper(), "Remarks", payment.remarks or "-"],
    ]
    sum_tbl = Table(summary_rows, colWidths=[42 * mm, 45 * mm, 42 * mm, 45 * mm])
    sum_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), LIGHT_BG),
                ("BACKGROUND", (2, 0), (2, -1), LIGHT_BG),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(sum_tbl)
    elements.append(Spacer(1, 14))
    elements.append(
        Paragraph(
            f"This is a computer-generated receipt from {biz}. Timestamp: {datetime.now().strftime('%d %b %Y %I:%M %p')}.",
            muted,
        )
    )
    doc.build(elements)
    return buf.getvalue()


def generate_excel_workbook(
    sheet_title: str,
    headers: Sequence[str],
    rows: Sequence[Sequence],
) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = sheet_title[:31]

    navy_fill = PatternFill(start_color="0F172A", end_color="0F172A", fill_type="solid")
    hdr_font = Font(color="FFFFFF", bold=True, size=11)

    ws.append(list(headers))
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = navy_fill
        cell.font = hdr_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    for r in rows:
        ws.append([float(v) if hasattr(v, "as_tuple") else v for v in r])

    for col_idx, header in enumerate(headers, start=1):
        col_letter = get_column_letter(col_idx)
        max_len = max([len(str(header))] + [len(str(row[col_idx - 1])) for row in rows]) if rows else len(str(header))
        ws.column_dimensions[col_letter].width = min(max(max_len + 4, 14), 42)

    ws.freeze_panes = "A2"
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()
