from datetime import date, datetime
from decimal import Decimal
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from .database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), unique=True, nullable=False, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(160), nullable=True)
    role = Column(String(20), nullable=False, default="accountant")  # admin | accountant
    password_hash = Column(String(255), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class Borrower(Base):
    __tablename__ = "borrowers"

    id = Column(Integer, primary_key=True, index=True)
    borrower_code = Column(String(32), unique=True, nullable=False, index=True)
    full_name = Column(String(160), nullable=False, index=True)
    mobile = Column(String(24), nullable=False, index=True)
    alt_mobile = Column(String(24), nullable=True)
    address = Column(Text, nullable=True)
    photo_url = Column(String(500), nullable=True)
    id_type = Column(String(40), nullable=True)  # PAN / Aadhaar / Voter ID / Passport
    id_number_encrypted = Column(Text, nullable=True)
    id_number_masked = Column(String(64), nullable=True)
    date_registered = Column(Date, default=date.today, nullable=False)
    notes = Column(Text, nullable=True)
    status = Column(String(20), default="active", nullable=False)  # active | inactive
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    loans = relationship("Loan", back_populates="borrower", cascade="all, delete-orphan")
    payments = relationship("Payment", back_populates="borrower")


class Loan(Base):
    __tablename__ = "loans"

    id = Column(Integer, primary_key=True, index=True)
    loan_code = Column(String(32), unique=True, nullable=False, index=True)
    borrower_id = Column(Integer, ForeignKey("borrowers.id"), nullable=False, index=True)
    parent_loan_id = Column(Integer, ForeignKey("loans.id"), nullable=True)

    principal_amount = Column(Numeric(14, 2), nullable=False)
    interest_rate_monthly = Column(Numeric(7, 3), nullable=False)
    interest_method = Column(String(20), nullable=False)  # flat | reducing
    repayment_frequency = Column(String(20), nullable=False, default="monthly")  # monthly | weekly | custom
    custom_interval_days = Column(Integer, nullable=True)
    duration_count = Column(Integer, nullable=False)
    installment_amount = Column(Numeric(14, 2), nullable=False)

    issue_date = Column(Date, nullable=False)
    first_repayment_date = Column(Date, nullable=False)
    payment_due_day = Column(Integer, nullable=False)
    processing_fee = Column(Numeric(14, 2), default=Decimal("0.00"), nullable=False)
    status = Column(String(20), default="active", nullable=False, index=True)  # active | overdue | closed | renewed
    notes = Column(Text, nullable=True)
    disclosure_text = Column(Text, nullable=True)

    total_interest_expected = Column(Numeric(14, 2), nullable=False)
    total_payable = Column(Numeric(14, 2), nullable=False)
    remaining_principal = Column(Numeric(14, 2), nullable=False)
    principal_recovered = Column(Numeric(14, 2), default=Decimal("0.00"), nullable=False)
    interest_collected = Column(Numeric(14, 2), default=Decimal("0.00"), nullable=False)
    late_fees_collected = Column(Numeric(14, 2), default=Decimal("0.00"), nullable=False)

    closed_date = Column(Date, nullable=True)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    borrower = relationship("Borrower", back_populates="loans")
    installments = relationship(
        "Installment",
        back_populates="loan",
        order_by="Installment.installment_number",
        cascade="all, delete-orphan",
    )
    payments = relationship("Payment", back_populates="loan", order_by="Payment.payment_date.desc()")


class Installment(Base):
    __tablename__ = "installments"
    __table_args__ = (UniqueConstraint("loan_id", "installment_number", name="uq_loan_installment_num"),)

    id = Column(Integer, primary_key=True, index=True)
    loan_id = Column(Integer, ForeignKey("loans.id"), nullable=False, index=True)
    installment_number = Column(Integer, nullable=False)
    due_date = Column(Date, nullable=False, index=True)

    opening_principal = Column(Numeric(14, 2), nullable=False)
    principal_due = Column(Numeric(14, 2), nullable=False)
    interest_due = Column(Numeric(14, 2), nullable=False)
    total_due = Column(Numeric(14, 2), nullable=False)
    closing_principal = Column(Numeric(14, 2), nullable=False)

    principal_paid = Column(Numeric(14, 2), default=Decimal("0.00"), nullable=False)
    interest_paid = Column(Numeric(14, 2), default=Decimal("0.00"), nullable=False)
    late_fee_paid = Column(Numeric(14, 2), default=Decimal("0.00"), nullable=False)

    status = Column(String(20), default="pending", nullable=False, index=True)  # pending | partial | paid | overdue
    paid_date = Column(Date, nullable=True)

    loan = relationship("Loan", back_populates="installments")


class Payment(Base):
    __tablename__ = "payments"

    id = Column(Integer, primary_key=True, index=True)
    receipt_number = Column(String(36), unique=True, nullable=False, index=True)
    loan_id = Column(Integer, ForeignKey("loans.id"), nullable=False, index=True)
    borrower_id = Column(Integer, ForeignKey("borrowers.id"), nullable=False, index=True)

    payment_date = Column(Date, nullable=False, index=True)
    amount_received = Column(Numeric(14, 2), nullable=False)
    payment_method = Column(String(30), nullable=False)  # Cash | UPI | Bank Transfer | Other
    transaction_ref = Column(String(100), nullable=True, index=True)

    principal_portion = Column(Numeric(14, 2), nullable=False)
    interest_portion = Column(Numeric(14, 2), nullable=False)
    late_fee = Column(Numeric(14, 2), default=Decimal("0.00"), nullable=False)
    remarks = Column(Text, nullable=True)

    is_reversed = Column(Boolean, default=False, nullable=False)
    reversed_at = Column(DateTime, nullable=True)
    reversal_reason = Column(Text, nullable=True)
    reversed_by = Column(Integer, ForeignKey("users.id"), nullable=True)

    recorded_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    loan = relationship("Loan", back_populates="payments")
    borrower = relationship("Borrower", back_populates="payments")


class LedgerEntry(Base):
    __tablename__ = "ledger_entries"

    id = Column(Integer, primary_key=True, index=True)
    transaction_code = Column(String(36), unique=True, nullable=False, index=True)
    borrower_id = Column(Integer, ForeignKey("borrowers.id"), nullable=False, index=True)
    loan_id = Column(Integer, ForeignKey("loans.id"), nullable=False, index=True)
    payment_id = Column(Integer, ForeignKey("payments.id"), nullable=True)

    entry_type = Column(String(30), nullable=False, index=True)  # disbursement | repayment | processing_fee | reversal | closure
    transaction_date = Column(Date, nullable=False, index=True)

    principal_amount = Column(Numeric(14, 2), default=Decimal("0.00"), nullable=False)
    interest_amount = Column(Numeric(14, 2), default=Decimal("0.00"), nullable=False)
    fee_amount = Column(Numeric(14, 2), default=Decimal("0.00"), nullable=False)
    total_amount = Column(Numeric(14, 2), nullable=False)

    payment_method = Column(String(30), nullable=True)
    remaining_loan_balance = Column(Numeric(14, 2), nullable=False)
    description = Column(Text, nullable=True)
    status = Column(String(20), default="completed", nullable=False)  # completed | reversed

    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(180), nullable=False)
    message = Column(Text, nullable=False)
    category = Column(String(40), nullable=False, index=True)  # upcoming | missed | overdue | loan_created | payment_recorded | loan_closed
    severity = Column(String(20), default="info", nullable=False)  # info | warning | danger | success
    related_loan_id = Column(Integer, ForeignKey("loans.id"), nullable=True)
    related_borrower_id = Column(Integer, ForeignKey("borrowers.id"), nullable=True)
    event_key = Column(String(120), unique=True, nullable=True, index=True)  # prevents duplicate auto-notifications
    is_read = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    username = Column(String(64), nullable=False)
    action = Column(String(80), nullable=False, index=True)
    entity_type = Column(String(50), nullable=False)
    entity_id = Column(String(64), nullable=True)
    details = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class AppSettings(Base):
    __tablename__ = "app_settings"

    id = Column(Integer, primary_key=True, default=1)
    business_name = Column(String(160), default="SmartMoney Capital", nullable=False)
    lender_name = Column(String(160), default="Arjun Mehta", nullable=False)
    lender_phone = Column(String(30), default="+91 98765 43210", nullable=False)
    lender_address = Column(Text, default="42 Nariman Financial Plaza, Mumbai 400021", nullable=False)
    currency_symbol = Column(String(10), default="₹", nullable=False)
    default_interest_rate = Column(Numeric(7, 3), default=Decimal("15.000"), nullable=False)
    default_interest_method = Column(String(20), default="interest_only", nullable=False)
    default_late_fee = Column(Numeric(14, 2), default=Decimal("250.00"), nullable=False)
    due_soon_days = Column(Integer, default=3, nullable=False)
    whatsapp_template = Column(
        Text,
        default="Hello {borrower_name}, gentle reminder from {business_name}: your installment of {amount} for Loan {loan_code} is due on {due_date}. Outstanding principal: {remaining_principal}. Thank you.",
        nullable=False,
    )
    sms_template = Column(
        Text,
        default="SmartMoney Reminder: Loan {loan_code} installment {amount} due {due_date}. Pay via UPI/Bank & share ref.",
        nullable=False,
    )
    legal_disclosure = Column(
        Text,
        default=(
            "Key Fact & Compliance Disclosure: Interest rate, calculation method (Flat or Reducing Balance), "
            "processing charges, repayment schedule, and late payment terms are transparently agreed in writing "
            "prior to disbursement in accordance with applicable Indian Contract Act, State Money Lenders Act, "
            "and RBI Fair Practices & Digital/Private Lending transparency principles. No hidden charges apply. "
            "Borrower identity details are encrypted and used strictly for KYC & statutory compliance."
        ),
        nullable=False,
    )
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)
