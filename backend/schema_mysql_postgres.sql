-- Reference Relational Schema for SmartMoney (PostgreSQL / MySQL 8+ Compatible)
-- SQLAlchemy auto-creates these tables on startup for SQLite, MySQL, or PostgreSQL via SMARTMONEY_DATABASE_URL.

CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTO_INCREMENT,
    username VARCHAR(64) NOT NULL UNIQUE,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(160),
    role VARCHAR(20) NOT NULL DEFAULT 'accountant',
    password_hash VARCHAR(255) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE borrowers (
    id INTEGER PRIMARY KEY AUTO_INCREMENT,
    borrower_code VARCHAR(32) NOT NULL UNIQUE,
    full_name VARCHAR(160) NOT NULL,
    mobile VARCHAR(24) NOT NULL,
    alt_mobile VARCHAR(24),
    address TEXT,
    photo_url VARCHAR(500),
    id_type VARCHAR(40),
    id_number_encrypted TEXT,
    id_number_masked VARCHAR(64),
    date_registered DATE NOT NULL,
    notes TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE loans (
    id INTEGER PRIMARY KEY AUTO_INCREMENT,
    loan_code VARCHAR(32) NOT NULL UNIQUE,
    borrower_id INTEGER NOT NULL REFERENCES borrowers(id),
    parent_loan_id INTEGER REFERENCES loans(id),
    principal_amount DECIMAL(14,2) NOT NULL,
    interest_rate_monthly DECIMAL(7,3) NOT NULL,
    interest_method VARCHAR(20) NOT NULL,
    repayment_frequency VARCHAR(20) NOT NULL DEFAULT 'monthly',
    custom_interval_days INTEGER,
    duration_count INTEGER NOT NULL,
    installment_amount DECIMAL(14,2) NOT NULL,
    issue_date DATE NOT NULL,
    first_repayment_date DATE NOT NULL,
    payment_due_day INTEGER NOT NULL,
    processing_fee DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    notes TEXT,
    disclosure_text TEXT,
    total_interest_expected DECIMAL(14,2) NOT NULL,
    total_payable DECIMAL(14,2) NOT NULL,
    remaining_principal DECIMAL(14,2) NOT NULL,
    principal_recovered DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    interest_collected DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    late_fees_collected DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    closed_date DATE,
    created_by INTEGER REFERENCES users(id),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE installments (
    id INTEGER PRIMARY KEY AUTO_INCREMENT,
    loan_id INTEGER NOT NULL REFERENCES loans(id),
    installment_number INTEGER NOT NULL,
    due_date DATE NOT NULL,
    opening_principal DECIMAL(14,2) NOT NULL,
    principal_due DECIMAL(14,2) NOT NULL,
    interest_due DECIMAL(14,2) NOT NULL,
    total_due DECIMAL(14,2) NOT NULL,
    closing_principal DECIMAL(14,2) NOT NULL,
    principal_paid DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    interest_paid DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    late_fee_paid DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    paid_date DATE,
    UNIQUE (loan_id, installment_number)
);

CREATE TABLE payments (
    id INTEGER PRIMARY KEY AUTO_INCREMENT,
    receipt_number VARCHAR(36) NOT NULL UNIQUE,
    loan_id INTEGER NOT NULL REFERENCES loans(id),
    borrower_id INTEGER NOT NULL REFERENCES borrowers(id),
    payment_date DATE NOT NULL,
    amount_received DECIMAL(14,2) NOT NULL,
    payment_method VARCHAR(30) NOT NULL,
    transaction_ref VARCHAR(100),
    principal_portion DECIMAL(14,2) NOT NULL,
    interest_portion DECIMAL(14,2) NOT NULL,
    late_fee DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    remarks TEXT,
    is_reversed BOOLEAN NOT NULL DEFAULT FALSE,
    reversed_at TIMESTAMP,
    reversal_reason TEXT,
    reversed_by INTEGER REFERENCES users(id),
    recorded_by INTEGER REFERENCES users(id),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE ledger_entries (
    id INTEGER PRIMARY KEY AUTO_INCREMENT,
    transaction_code VARCHAR(36) NOT NULL UNIQUE,
    borrower_id INTEGER NOT NULL REFERENCES borrowers(id),
    loan_id INTEGER NOT NULL REFERENCES loans(id),
    payment_id INTEGER REFERENCES payments(id),
    entry_type VARCHAR(30) NOT NULL,
    transaction_date DATE NOT NULL,
    principal_amount DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    interest_amount DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    fee_amount DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    total_amount DECIMAL(14,2) NOT NULL,
    payment_method VARCHAR(30),
    remaining_loan_balance DECIMAL(14,2) NOT NULL,
    description TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'completed',
    created_by INTEGER REFERENCES users(id),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
