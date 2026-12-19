"""
Baseline Model Comparison Script:
Trains TF-IDF (word 1-2 n-grams) + Logistic Regression and LinearSVC
on the identical train/val/test split for rigorous comparison against BERT.
"""

import argparse
import json
from pathlib import Path
import joblib
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.svm import LinearSVC
from sklearn.metrics import accuracy_score, classification_report, precision_recall_fscore_support

LABELS = [
    "Non-bullying",
    "Insulting Language",
    "Harassment",
    "Threatening Language",
    "Hate-related Language",
]


def evaluate_pipeline(name: str, pipe: Pipeline, test_df: pd.DataFrame) -> dict:
    preds = pipe.predict(test_df["text"])
    y_true = test_df["label"].to_numpy()
    acc = accuracy_score(y_true, preds)
    prec, rec, f1, _ = precision_recall_fscore_support(y_true, preds, average="macro", zero_division=0)
    report = classification_report(y_true, preds, target_names=LABELS, output_dict=True, zero_division=0)
    return {
        "model": name,
        "accuracy": float(acc),
        "macro_precision": float(prec),
        "macro_recall": float(rec),
        "macro_f1": float(f1),
        "per_class": report,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, default=Path(__file__).resolve().parent.parent / "saved_model" / "baselines")
    args = parser.parse_args()

    train_df = pd.read_csv(args.data_dir / "train.csv")
    test_df = pd.read_csv(args.data_dir / "test.csv")
    args.output_dir.mkdir(parents=True, exist_ok=True)

    lr_pipe = Pipeline([
        ("tfidf", TfidfVectorizer(ngram_range=(1, 2), max_features=40000, sublinear_tf=True)),
        ("clf", LogisticRegression(max_iter=1000, class_weight="balanced")),
    ])
    lr_pipe.fit(train_df["text"], train_df["label"])
    joblib.dump(lr_pipe, args.output_dir / "tfidf_logreg.joblib")
    lr_metrics = evaluate_pipeline("TF-IDF + LogisticRegression", lr_pipe, test_df)

    svm_pipe = Pipeline([
        ("tfidf", TfidfVectorizer(ngram_range=(1, 2), max_features=40000, sublinear_tf=True)),
        ("clf", LinearSVC(class_weight="balanced")),
    ])
    svm_pipe.fit(train_df["text"], train_df["label"])
    joblib.dump(svm_pipe, args.output_dir / "tfidf_linearsvc.joblib")
    svm_metrics = evaluate_pipeline("TF-IDF + LinearSVC", svm_pipe, test_df)

    results = {"logistic_regression": lr_metrics, "linear_svc": svm_metrics}
    (args.output_dir / "baseline_metrics.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
