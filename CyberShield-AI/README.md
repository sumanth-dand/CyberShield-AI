# CyberShield AI
**AI-Powered Cyberbullying Detection, Digital Evidence Management & Blockchain-Based Complaint System**

Academic prototype built for CSE–IoT with Blockchain engineering research.

---

## Complete Folder Structure
```text
CyberShield-AI/
├── ai_model/
│   ├── dataset/prepare_dataset.py       # Jigsaw/HateXplain preprocessing & 70/15/15 split
│   ├── training/train_bert.py           # DistilBERT/BERT PyTorch fine-tuning
│   ├── training/train_baseline_tfidf.py # TF-IDF + LogisticRegression & LinearSVC baselines
│   ├── training/evaluate_models.py      # Accuracy, Macro F1, Confusion Matrix, False Positives
│   └── saved_model/README.md
├── backend/
│   ├── app/
│   │   ├── main.py                      # FastAPI entrypoint + CORS + SlowAPI rate limiting
│   │   ├── config.py                    # Env-based settings
│   │   ├── database.py                  # SQLAlchemy engine & session dependency
│   │   ├── security.py                  # JWT + bcrypt hashing + RBAC
│   │   ├── models/tables.py             # 8 PostgreSQL ORM models
│   │   ├── schemas/dto.py               # Pydantic input validation schemas
│   │   ├── routes/                      # auth, posts, comments, detection, evidence, admin, complaints
│   │   └── services/                    # bert_service, hashing_service, blockchain_service, pdf_service
│   └── requirements.txt
├── blockchain/
│   ├── contracts/EvidenceRegistry.sol   # Solidity smart contract
│   ├── scripts/compile_and_deploy.py    # py-solc-x + Web3.py Ganache deployment
│   └── artifacts/EvidenceRegistry.abi.json
├── database/schema.sql                  # PostgreSQL 16 DDL schema + indexes
├── documentation/
│   ├── ACADEMIC_PROJECT_REPORT.md
│   └── ARCHITECTURE_AND_DIAGRAMS.md
├── reports/README.md
└── docker-compose.yml
```

*(Note: The interactive full-stack preview in this AI Studio workspace runs via `server.ts` + `src/` on port 3000 with SQLite persistence, live JWT/bcrypt auth, file upload validation, SHA-256 hashing, Demo/Gemini AI mode, Demo/Ganache ledger mode, and PDFKit report export.)*

---

## Quick Setup & Execution (Standalone Python + Ganache + PostgreSQL Stack)

### 1. Start PostgreSQL & Ganache via Docker
```bash
cd CyberShield-AI
docker compose up -d postgres ganache
```

### 2. Compile & Deploy `EvidenceRegistry.sol`
```bash
export GANACHE_RPC_URL="http://127.0.0.1:7545"
export GANACHE_PRIVATE_KEY="<your-local-ganache-account-private-key>"
python blockchain/scripts/compile_and_deploy.py
```

### 3. Preprocess Dataset & Train AI Models
```bash
python ai_model/dataset/prepare_dataset.py --input path/to/jigsaw_train.csv
python ai_model/training/train_baseline_tfidf.py --data-dir ai_model/dataset/processed
python ai_model/training/train_bert.py --data-dir ai_model/dataset/processed
python ai_model/training/evaluate_models.py --test-csv ai_model/dataset/processed/test.csv --model-dir ai_model/saved_model
```

### 4. Run FastAPI Backend
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 5. Configure YouTube Data API v3
1. Open Google Cloud Console and enable **YouTube Data API v3**.
2. Create an **API Key** restricted to YouTube Data API v3.
3. Add `YOUTUBE_API_KEY="your-api-key"` to `.env` (or AI Studio Secrets panel). Never expose it in frontend `VITE_*` variables.

### 6. Run Live AI Studio Preview (Node.js + React)
```bash
npm install
npm run dev
```

---

## Disclaimer
CyberShield AI is an academic prototype. Machine learning predictions are probabilistic indicators requiring human review—they do not constitute legal findings, declare guilt, or automatically transmit complaints to law enforcement.
