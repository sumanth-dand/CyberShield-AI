from io import BytesIO
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def generate_evidence_pdf(report_data: dict) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, rightMargin=42, leftMargin=42, topMargin=42, bottomMargin=42)
    styles = getSampleStyleSheet()
    elements = []

    elements.append(Paragraph("<b>CyberShield AI — Digital Evidence Summary Report</b>", styles["Title"]))
    elements.append(Spacer(1, 8))
    elements.append(
        Paragraph(
            "AI-Powered Cyberbullying Detection, Digital Evidence Management & Blockchain-Based Complaint System",
            styles["Normal"],
        )
    )
    elements.append(Spacer(1, 14))

    rows = [
        ["Project Name", "CyberShield AI (Academic Research Prototype)"],
        ["Unique Case ID", report_data["case_id"]],
        ["Report Generation Date", report_data["generated_at"]],
        ["Public Username", f"@{report_data['public_username']}"],
        ["Post Reference", f"Post #{report_data['post_id']} — {report_data['post_title']}"],
        ["Original Comment", report_data["original_comment"]],
        ["Detection Category", report_data["category"]],
        ["AI Confidence", f"{report_data['confidence'] * 100:.2f}%"],
        ["Evidence SHA-256 Hash", report_data["sha256_hash"]],
        ["Blockchain Tx Hash", report_data["tx_hash"]],
        ["Blockchain Verification", "VERIFIED" if report_data["blockchain_verified"] else "UNVERIFIED"],
        ["Admin Review Decision", report_data["admin_decision"].upper()],
        ["Admin Review Notes", report_data["admin_notes"]],
    ]

    table = Table(rows, colWidths=[150, 355])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F1F5F9")),
                ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#0F172A")),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(table)
    elements.append(Spacer(1, 16))
    elements.append(
        Paragraph(
            "<b>Disclaimer:</b> AI predictions are probabilistic indicators requiring human review and do NOT constitute a legal finding. This system does not file complaints with police or government authorities.",
            styles["Normal"],
        )
    )
    doc.build(elements)
    return buffer.getvalue()
