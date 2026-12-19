"""
Comprehensive Evaluation & False-Positive Analysis Script:
Computes Accuracy, Macro Precision, Macro Recall, Macro F1-score, Confusion Matrix,
Per-Class Metrics, and exports False-Positive samples for qualitative review.
"""

import argparse
import json
from pathlib import Path
import numpy as np
import pandas as pd
import torch
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    precision_recall_fscore_support,
)
from transformers import AutoModelForSequenceClassification, AutoTokenizer

LABELS = [
    "Non-bullying",
    "Insulting Language",
    "Harassment",
    "Threatening Language",
    "Hate-related Language",
]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--test-csv", type=Path, required=True)
    parser.add_argument("--model-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, default=Path(__file__).resolve().parent / "eval_outputs")
    args = parser.parse_args()

    args.output_dir.mkdir(parents=True, exist_ok=True)
    df = pd.read_csv(args.test_csv)

    tokenizer = AutoTokenizer.from_pretrained(args.model_dir)
    model = AutoModelForSequenceClassification.from_pretrained(args.model_dir)
    model.eval()

    preds = []
    confidences = []
    batch_size = 32
    texts = df["text"].tolist()

    with torch.no_grad():
        for i in range(0, len(texts), batch_size):
            batch = texts[i : i + batch_size]
            enc = tokenizer(batch, truncation=True, padding=True, max_length=192, return_tensors="pt")
            logits = model(**enc).logits
            probs = torch.softmax(logits, dim=-1)
            max_probs, pred_ids = torch.max(probs, dim=-1)
            preds.extend(pred_ids.cpu().numpy().tolist())
            confidences.extend(max_probs.cpu().numpy().tolist())

    y_true = df["label"].to_numpy()
    y_pred = np.array(preds)

    acc = accuracy_score(y_true, y_pred)
    prec, rec, f1, _ = precision_recall_fscore_support(y_true, y_pred, average="macro", zero_division=0)
    cm = confusion_matrix(y_true, y_pred, labels=list(range(len(LABELS))))
    report = classification_report(y_true, y_pred, target_names=LABELS, output_dict=True, zero_division=0)

    # False-positive analysis: true label == 0 (Non-bullying) predicted as harmful (> 0)
    fp_mask = (y_true == 0) & (y_pred > 0)
    fp_df = df[fp_mask].copy()
    fp_df["predicted_category"] = [LABELS[i] for i in y_pred[fp_mask]]
    fp_df["confidence"] = [confidences[idx] for idx in np.where(fp_mask)[0]]
    fp_df.to_csv(args.output_dir / "false_positives.csv", index=False)

    summary = {
        "accuracy": float(acc),
        "macro_precision": float(prec),
        "macro_recall": float(rec),
        "macro_f1": float(f1),
        "confusion_matrix": cm.tolist(),
        "labels": LABELS,
        "per_class_report": report,
        "false_positive_count": int(fp_mask.sum()),
    }
    (args.output_dir / "bert_evaluation.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
