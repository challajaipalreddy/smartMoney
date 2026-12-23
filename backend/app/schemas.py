from datetime import date, datetime
from decimal import Decimal
from typing import List, Optional
from pydantic import BaseModel, Field, field_validator


class LoginRequest(BaseModel):
    username: str
    password: str


class UserCreate(BaseModel):
    username: str = Field(..., min_length=3, max_length=64)
    full_name: str = Field(..., min_length=2, max_length=120)
    email: Optional[str] = None
    role: str = Field(default="accountant")
    password: str = Field(..., min_length=6)

    @field_validator("role")
    @classmethod
    def check_role(cls, v: str) -> str:
        if v not in ("admin", "accountant"):
            raise ValueError("Role must be 'admin' or 'accountant'")
        return v


class UserOut(BaseModel):
    id: int
    username: str
    full_name: str
    email: Optional[str]
    role: str
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class BorrowerCreate(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=160)
    mobile: str = Field(..., min_length=7, max_length=24)
    alt_mobile: Optional[str] = None
    address: Optional[str] = None
    photo_url: Optional[str] = None
    id_type: Optional[str] = None
    id_number: Optional[str] = None
    date_registered: Optional[date] = None
    notes: Optional[str] = None
    status: str = "active"


class BorrowerUpdate(BaseModel):
    full_name: Optional[str] = None
    mobile: Optional[str] = None
    alt_mobile: Optional[str] = None
    address: Optional[str] = None
    photo_url: Optional[str] = None
    id_type: Optional[str] = None
    id_number: Optional[str] = None
    notes: Optional[str] = None
    status: Optional[str] = None


class SchedulePreviewRequest(BaseModel):
    principal_amount: Decimal = Field(..., gt=0)
    interest_rate_monthly: Decimal = Field(..., ge=0, le=100)
    duration_count: int = Field(default=1, ge=1, le=360)
    interest_method: str = Field(default="interest_only")
    repayment_frequency: str = Field(default="monthly")
    custom_interval_days: Optional[int] = Field(default=None, ge=1, le=365)
    first_repayment_date: Optional[date] = None
    payment_due_day: Optional[int] = Field(default=None, ge=1, le=31)
    custom_installment_amount: Optional[Decimal] = Field(default=None, gt=0)

    @field_validator("interest_method")
    @classmethod
    def check_method(cls, v: str) -> str:
        if v not in ("interest_only", "flat", "reducing"):
            raise ValueError("interest_method must be 'interest_only', 'flat', or 'reducing'")
        return v

    @field_validator("repayment_frequency")
    @classmethod
    def check_freq(cls, v: str) -> str:
        if v not in ("monthly", "weekly", "custom"):
            raise ValueError("repayment_frequency must be 'monthly', 'weekly', or 'custom'")
        return v


class LoanCreate(SchedulePreviewRequest):
    borrower_id: int
    issue_date: date
    processing_fee: Decimal = Field(default=Decimal("0.00"), ge=0)
    notes: Optional[str] = None
    disclosure_text: Optional[str] = None
    parent_loan_id: Optional[int] = None
    past_periods_paid: int = Field(default=0, ge=0, le=120)
    past_payment_method: str = Field(default="Cash")


class EarlyClosureRequest(BaseModel):
    closure_date: date
    foreclosure_fee: Decimal = Field(default=Decimal("0.00"), ge=0)
    interest_waiver: Decimal = Field(default=Decimal("0.00"), ge=0)
    payment_method: str = "Bank Transfer"
    transaction_ref: Optional[str] = None
    remarks: Optional[str] = None


class LoanRenewRequest(BaseModel):
    new_principal_amount: Decimal = Field(..., gt=0)
    interest_rate_monthly: Decimal = Field(..., ge=0, le=100)
    duration_count: int = Field(default=1, ge=1, le=360)
    interest_method: str = "interest_only"
    repayment_frequency: str = "monthly"
    custom_interval_days: Optional[int] = None
    issue_date: date
    first_repayment_date: date
    payment_due_day: Optional[int] = None
    processing_fee: Decimal = Field(default=Decimal("0.00"), ge=0)
    custom_installment_amount: Optional[Decimal] = None
    notes: Optional[str] = None


class PaymentCreate(BaseModel):
    borrower_id: int
    loan_id: int
    payment_date: date
    amount_received: Decimal = Field(..., gt=0)
    payment_method: str = "UPI"
    transaction_ref: Optional[str] = None
    principal_portion: Decimal = Field(..., ge=0)
    interest_portion: Decimal = Field(..., ge=0)
    late_fee: Decimal = Field(default=Decimal("0.00"), ge=0)
    remarks: Optional[str] = None

    @field_validator("payment_method")
    @classmethod
    def check_pm(cls, v: str) -> str:
        if v not in ("Cash", "UPI", "Bank Transfer", "Other"):
            raise ValueError("Invalid payment method")
        return v


class PaymentReverseRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=500)


class SettingsUpdate(BaseModel):
    business_name: Optional[str] = None
    lender_name: Optional[str] = None
    lender_phone: Optional[str] = None
    lender_address: Optional[str] = None
    currency_symbol: Optional[str] = None
    default_interest_rate: Optional[Decimal] = None
    default_interest_method: Optional[str] = None
    default_late_fee: Optional[Decimal] = None
    due_soon_days: Optional[int] = None
    whatsapp_template: Optional[str] = None
    sms_template: Optional[str] = None
    legal_disclosure: Optional[str] = None
