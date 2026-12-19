"""
Dataset Preprocessing Pipeline for CyberShield AI (5-Class Cyberbullying Taxonomy).

Supported Open/Licensed Academic Datasets:
1. Jigsaw Toxic Comment Classification / Unintended Bias (CC0 / Kaggle Research License)
2. HateXplain (MIT License - Mathew et al., AAAI 2021)
3. Davidson et al. Hate Speech & Offensive Language (MIT License, ICWSM 2017)

Maps source labels into the unified 5-class taxonomy:
  0 -> Non-bullying
  1 -> Insulting Language
  2 -> Harassment
  3 -> Threatening Language
  4 -> Hate-related Language
"""

import argparse
import re
from pathlib import Path
import pandas as pd
from sklearn.model_selection import train_test_split

LABELS = [
    "Non-bullying",
    "Insulting Language",
    "Harassment",
    "Threatening Language",
    "Hate-related Language",
]
LABEL_TO_ID = {label: idx for idx, label in enumerate(LABELS)}


def clean_comment_text(text: str) -> str:
    if not isinstance(text, str):
        return ""
    text = re.sub(r"https?://\S+", "[URL]", text)
    text = re.sub(r"@[A-Za-z0-9_]+", "[USER]", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def map_jigsaw_row(row: pd.Series) -> str:
    # Priority order from highest severity to lowest
    if int(row.get("threat", 0)) == 1:
        return "Threatening Language"
    if int(row.get("identity_hate", 0)) == 1:
        return "Hate-related Language"
    if int(row.get("severe_toxic", 0)) == 1 or int(row.get("toxic", 0)) == 1:
        if int(row.get("insult", 0)) == 1 and int(row.get("severe_toxic", 0)) == 0:
            return "Insulting Language"
        return "Harassment"
    if int(row.get("insult", 0)) == 1 or int(row.get("obscene", 0)) == 1:
        return "Insulting Language"
    return "Non-bullying"


def prepare_dataset(input_csv: Path, output_dir: Path, seed: int = 42) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    df = pd.read_csv(input_csv)

    if "comment_text" not in df.columns:
        raise ValueError("Expected 'comment_text' column in input CSV (Jigsaw schema).")

    df["text"] = df["comment_text"].apply(clean_comment_text)
    df = df[df["text"].str.len() >= 3].copy()

    if "category" in df.columns and df["category"].isin(LABELS).all():
        df["label_name"] = df["category"]
    else:
        df["label_name"] = df.apply(map_jigsaw_row, axis=1)

    df["label"] = df["label_name"].map(LABEL_TO_ID)
    df = df[["text", "label_name", "label"]].drop_duplicates(subset=["text"]).reset_index(drop=True)

    train_df, temp_df = train_test_split(
        df, test_size=0.30, stratify=df["label"], random_state=seed
    )
    val_df, test_df = train_test_split(
        temp_df, test_size=0.50, stratify=temp_df["label"], random_state=seed
    )

    train_df.to_csv(output_dir / "train.csv", index=False)
    val_df.to_csv(output_dir / "val.csv", index=False)
    test_df.to_csv(output_dir / "test.csv", index=False)

    print("Dataset split summary:")
    print(f"  Train: {len(train_df)} | Val: {len(val_df)} | Test: {len(test_df)}")
    print("Class distribution (train):")
    print(train_df["label_name"].value_counts())


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, required=True, help="Path to raw CSV dataset")
    parser.add_argument("--output-dir", type=Path, default=Path(__file__).resolve().parent / "processed")
    args = parser.parse_args()
    prepare_dataset(args.input, args.output_dir)
