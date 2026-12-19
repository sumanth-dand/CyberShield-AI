# CyberShield AI — Complete Academic Mini-Project Report
### AI-Powered Cyberbullying Detection, Digital Evidence Management and Blockchain-Based Complaint System

---

## 1. Abstract
Online harassment and cyberbullying across social media platforms often leave targets without verifiable, tamper-evident records. Screenshots are trivial to forge, and centralized moderation logs can be altered or deleted without an independent integrity trail. **CyberShield AI** is a research-oriented academic prototype designed for a four-member CSE–IoT with Blockchain engineering team. It combines a simulated social media platform, five-category transformer-based text classification (`Non-bullying`, `Insulting Language`, `Harassment`, `Threatening Language`, `Hate-related Language`), canonical SHA-256 evidence hashing, Solidity smart contract anchoring (`EvidenceRegistry.sol` on Ganache), human-in-the-loop Security Operations Center (SOC) review, and user-initiated PDF evidence summary generation. Crucially, the system treats machine learning outputs strictly as moderation indicators requiring human verification—never declaring guilt automatically or filing complaints with external authorities.

---

## 2. Problem Statement
1. **Unverified Evidence**: Affected users relying on ad-hoc screenshots cannot prove that a comment's text, author handle, and timestamp were not altered post-capture.
2. **Privacy Leakage on Public Ledgers**: Storing raw offensive comments or personal identities directly on a blockchain violates privacy principles and immutably exposes sensitive content.
3. **False-Positive Overreach**: Fully automated moderation bans driven solely by NLP classifiers risk penalizing benign technical critique or sarcasm without human due process.

---

## 3. Objectives
- Build an interactive simulated social media platform supporting user registration, text/video posts, commenting, and user-submitted complaints.
- Train and evaluate a fine-tuned DistilBERT/BERT five-class classifier against TF-IDF + Logistic Regression and LinearSVC baselines using licensed academic datasets.
- Generate canonical off-chain evidence packets, hash them with SHA-256, and anchor only the case reference and 256-bit digest on a Ganache blockchain via `EvidenceRegistry.sol`.
- Provide an authenticated SOC Admin Dashboard with audit logging, hash re-verification, and human approval/rejection workflows.
- Enable affected users to download a formal PDF Evidence Summary Report only after human administrator approval.

---

## 4. Existing System vs. Proposed System
| Dimension | Existing Moderation Systems | Proposed System (CyberShield AI) |
| :--- | :--- | :--- |
| **Evidence Format** | Local screenshots or mutable platform logs | Canonical JSON record + SHA-256 digest + Blockchain timestamp |
| **Classification Granularity** | Binary toxic / non-toxic flags | 5-class taxonomy (`Non-bullying`, `Insulting`, `Harassment`, `Threatening`, `Hate-related`) |
| **Privacy Preservation** | Centralized storage without cryptographic separation | Off-chain relational DB for text; on-chain storage restricted to `caseId` + `bytes32` hash |
| **Decision Governance** | Often automated shadow-bans or opaque queues | Mandatory human SOC review + immutable `audit_logs` before PDF issuance |
| **User Empowerment** | In-app ticket status only | Self-service downloadable PDF evidence report with independent verification data |

---

## 5. AI Model Methodology
- **Datasets**: Supports open, properly licensed datasets including Jigsaw Toxic Comment Classification, HateXplain (MIT), and Davidson et al. (MIT), preprocessed via `ai_model/dataset/prepare_dataset.py` into stratified 70/15/15 train/val/test splits.
- **Transformer Architecture**: Fine-tunes `distilbert-base-uncased` (`ai_model/training/train_bert.py`) with class-balanced cross-entropy loss (`compute_class_weight`) to counter severe class imbalance on rare classes such as `Threatening Language`.
- **Baselines**: Trains TF-IDF (word 1–2 n-grams, 40k features) + Logistic Regression and LinearSVC (`ai_model/training/train_baseline_tfidf.py`) on identical splits for rigorous empirical comparison.
- **Evaluation Metrics**: Accuracy, Macro Precision, Macro Recall, Macro F1-score, Confusion Matrix, per-class breakdown, and false-positive CSV export (`ai_model/training/evaluate_models.py`).
- **Honest Demo Mode**: When fine-tuned PyTorch weights are not mounted in the live sandbox, the runtime clearly discloses Demo Mode and never fabricates benchmark accuracy scores.

---

## 6. Blockchain Methodology
- **Smart Contract (`EvidenceRegistry.sol`)**:
  - `registerEvidence(string caseId, bytes32 evidenceHash)`: Restricted via `onlyAuthorized` modifier; blocks empty/zero inputs and duplicate `caseId` registrations; emits `EvidenceRegistered`.
  - `verifyEvidence(string caseId, bytes32 evidenceHash)`: Read-only comparison returning `(bool matches, uint256 timestamp, address registrar)`.
  - `getEvidence(string caseId)`: Retrieves anchored digest, block timestamp, registrar address, and existence flag.
- **Privacy Boundary**: Only `caseId` and `sha256_hash` (`bytes32`) are written to Ganache. Comment text, usernames, passwords, and IP addresses remain strictly off-chain.
- **Key Security**: RPC URLs and private keys are injected exclusively via server-side environment variables and never committed to source control.

---

## 7. Module Descriptions
1. **Authentication & RBAC Module**: JWT Bearer sessions, `bcrypt` password hashing, username sanitization, and role separation (`user` vs. `admin`).
2. **Social Feed & Media Upload Module**: Text/image/video posting with strict MIME allowlisting and 25 MB upload caps.
3. **AI Detection Engine**: Real-time comment classification on submission + standalone sandbox testing.
4. **Evidence & Hashing Module**: Deterministic sorted-key canonical JSON serialization + SHA-256 hashing (`buildCanonicalEvidence` / `compute_canonical_sha256`).
5. **Blockchain Integration Module**: `ethers` / `Web3.py` smart contract registration and verification (`ganache-live` or clearly labeled `demo-ledger`).
6. **SOC Admin & Audit Module**: KPI analytics, case approval/rejection with mandatory justification notes, and append-only `audit_logs`.
7. **Complaint & PDF Report Module**: Generates standardized PDF summaries (`ReportLab` / `PDFKit`) containing Case ID, hashes, verification result, admin decision, and legal disclaimer.

---

## 8. Testing Methodology
- **Unit & Integrity Testing**: Verify deterministic SHA-256 recomputation detects even a 1-character alteration in `comment_snapshot`.
- **Smart Contract Testing**: Verify `registerEvidence` rejects unauthorized accounts and duplicate `caseId` submissions on Ganache.
- **API & Security Testing**: Validate rate limiting, JWT expiration, admin RBAC rejection (`403 Forbidden`) for regular users, and file upload MIME/size enforcement.
- **ML Evaluation Testing**: Compare BERT vs. TF-IDF baselines on Macro F1 and inspect `false_positives.csv` for technical/benign false alarms.

---

## 9. Results, Limitations & Future Enhancements
- **Limitations**: Sarcasm, regional code-mixed slang, and multi-turn conversational context remain challenging for single-comment classifiers; local Ganache requires private VM/node hosting for multi-node consensus demonstrations.
- **Future Enhancements**: Multimodal OCR/ASR moderation for uploaded video frames, federated privacy-preserving model updates, and Layer-2 testnet deployment for institutional consortium verification.

---

## 10. Conclusion
CyberShield AI demonstrates a practical, ethically bounded blueprint for combining modern NLP moderation with cryptographic evidence preservation. By separating probabilistic AI triage from human governance and keeping sensitive content off-chain, the prototype bridges technical rigor with responsible academic engineering.
