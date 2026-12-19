# System Architecture & Diagrams — CyberShield AI

## 1. High-Level System Architecture
```
+-------------------------------------------------------------------+
|                   React + Vite + Tailwind Frontend                |
|  Landing | Feed | Post/Video | Comments | AI Lab | SOC | Verify   |
+---------------------------------+---------------------------------+
                                  | HTTPS / REST JSON (JWT Bearer)
                                  v
+-------------------------------------------------------------------+
|              API Server (Express / Python FastAPI)                |
|  Auth & RBAC | Rate Limiter | Multer Upload Guard | PDF Generator |
+--------+------------------------+------------------------+--------+
         |                        |                        |
         v                        v                        v
+----------------+     +---------------------+    +-----------------+
| AI Classifier  |     | Relational Database |    | Blockchain Node |
| DistilBERT /   |     | PostgreSQL (8 tbls) |    | Ganache +       |
| Demo Fallback  |     | Off-chain evidence  |    | EvidenceRegistry|
+----------------+     +---------------------+    +-----------------+
```

## 2. Data Flow Diagram (Level 1)
```
[User] --(1. Register/Login)--> (Auth Service) --(JWT)--> [User]
[User] --(2. Post Comment)----> (Comment API)
                                     |
                      (3. Classify 5 categories)
                                     v
                              [AI Classifier]
                                     |
              +----------------------+----------------------+
              | Non-bullying                                | Flagged
              v                                             v
     (Store Detection)                        (4. Build Canonical JSON + SHA-256)
                                                            |
                                              (5. registerEvidence(caseId, hash))
                                                            v
                                              [Ganache EvidenceRegistry.sol]
                                                            |
                                              (6. Save tx_hash + block_number)
                                                            v
[SOC Admin] --(7. Review & Approve/Reject)--> (Audit Log + Review Table)
                                                            |
[Affected User] <--(8. Download Verified PDF Report)--------+
```

## 3. Use Case Summary
- **Platform User**: Register, Sign In, Create Text/Video Post, Comment on Posts, View Own Comment Detections, Report Harmful Content, Track Complaint Status, Download Approved Evidence PDF.
- **SOC Administrator**: Claim/Authenticate Admin Role, Inspect SOC Metrics, Review Flagged Cases, Approve/Reject with Notes, Recompute SHA-256 & Verify On-Chain Digest, Inspect Audit Trail.

## 4. Entity-Relationship Diagram (8 Tables)
```
users (1) ----< (N) posts (1) ----< (N) comments (1) ---- (1) detections
  |                                                             |
  |                                                             | (1)
  +----< (N) complaints (N) >---- (1) evidence (1) -------------+
  |                                       |
  +----< (N) admin_reviews (N) >----------+
  |
  +----< (N) audit_logs
```
