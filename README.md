# SmartMoney – Money Lending & Loan Management System

A full-stack financial management system built with **FastAPI**, **SQLAlchemy**, **React.js**, **Tailwind CSS**, and **Recharts**.

## Publish Free 24/7 on Render (Recommended)
This project includes a ready-to-deploy `Dockerfile` and `render.yaml` Blueprint (Free Web Service + Free PostgreSQL):

1. Push this repository to **GitHub** (private repo recommended).
2. Log into [Render](https://render.com) (free account, no credit card required).
3. Click **New + → Blueprint**, select your GitHub repository, and click **Apply**.
4. Render builds the Docker container, provisions the PostgreSQL database, and gives you a live `https://smartmoney-app.onrender.com` URL.

## Access Control
- Only your configured Admin account has access to the application (`LoginPage` displays no public/demo credentials).

## Local Run
```powershell
cd C:\Users\hp\.gemini\antigravity\scratch\smartmoney\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```
Open http://127.0.0.1:8000
