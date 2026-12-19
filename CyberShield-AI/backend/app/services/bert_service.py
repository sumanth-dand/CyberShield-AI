from pathlib import Path
from typing import Tuple
import torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer
from ..config import settings

LABELS = [
    "Non-bullying",
    "Insulting Language",
    "Harassment",
    "Threatening Language",
    "Hate-related Language",
]

_tokenizer = None
_model = None
_loaded = False


def _load_model_if_available() -> bool:
    global _tokenizer, _model, _loaded
    if _loaded:
        return True
    model_path = Path(settings.BERT_MODEL_DIR)
    if (model_path / "config.json").exists():
        _tokenizer = AutoTokenizer.from_pretrained(model_path)
        _model = AutoModelForSequenceClassification.from_pretrained(model_path)
        _model.eval()
        _loaded = True
        return True
    return False


def classify_text(text: str) -> Tuple[str, float, bool, str]:
    """
    Returns (category, confidence, is_flagged, model_version).
    Falls back to clearly labeled Demo Mode if fine-tuned weights are not present.
    """
    if _load_model_if_available() and _tokenizer is not None and _model is not None:
        enc = _tokenizer(text, truncation=True, padding=True, max_length=192, return_tensors="pt")
        with torch.no_grad():
            logits = _model(**enc).logits
            probs = torch.softmax(logits, dim=-1)[0]
            conf, idx = torch.max(probs, dim=-1)
        category = LABELS[int(idx.item())]
        return category, round(float(conf.item()), 4), category != "Non-bullying", "distilbert-cybershield-v1.0"

    # Demo mode heuristic when local fine-tuned weights have not been trained yet
    lower = text.lower()
    if any(w in lower for w in ("kill", "wreck", "attack", "wait outside", "hurt")):
        return "Threatening Language", 0.89, True, "demo-heuristic (BERT offline)"
    if any(w in lower for w in ("subhuman", "vermin", "inferior")):
        return "Hate-related Language", 0.87, True, "demo-heuristic (BERT offline)"
    if any(w in lower for w in ("pathetic", "nobody wants you", "drop out", "worthless")):
        return "Harassment", 0.85, True, "demo-heuristic (BERT offline)"
    if any(w in lower for w in ("idiot", "stupid", "moron", "sloppy")):
        return "Insulting Language", 0.78, True, "demo-heuristic (BERT offline)"
    return "Non-bullying", 0.94, False, "demo-heuristic (BERT offline)"


def classify_youtube_comment(text: str) -> dict:
    """
    7-class YouTube cyberbullying classifier (Normal, Toxic, Harassment, Cyberbullying,
    Threatening, Hate Speech, Insulting) with Severity and Classification Reason.
    Explicitly guards against flagging benign negative criticism as cyberbullying.
    """
    category, confidence, is_flagged, model_version = classify_text(text)
    lower = text.lower()

    if not is_flagged:
        return {
            "category": "Normal",
            "confidence": confidence,
            "severity": "Low",
            "is_harmful": False,
            "reason": "Evaluated as constructive, neutral, or non-abusive negative opinion without targeted harassment.",
            "model_version": model_version,
        }

    if category == "Threatening Language":
        return {
            "category": "Threatening",
            "confidence": confidence,
            "severity": "Critical",
            "is_harmful": True,
            "reason": "Detected explicit threat of physical harm or intimidation.",
            "model_version": model_version,
        }
    if category == "Hate-related Language":
        return {
            "category": "Hate Speech",
            "confidence": confidence,
            "severity": "Critical",
            "is_harmful": True,
            "reason": "Detected dehumanizing or identity-targeted hate speech.",
            "model_version": model_version,
        }
    if category == "Harassment":
        is_cyberbullying = any(w in lower for w in ("kill yourself", "kys", "drop out", "everyone hates you", "delete your channel"))
        return {
            "category": "Cyberbullying" if is_cyberbullying else "Harassment",
            "confidence": confidence,
            "severity": "High",
            "is_harmful": True,
            "reason": "Detected targeted personal degradation or repeated harassment directed at an individual.",
            "model_version": model_version,
        }

    is_toxic = any(w in lower for w in ("toxic", "scum", "trash", "garbage"))
    return {
        "category": "Toxic" if is_toxic else "Insulting",
        "confidence": confidence,
        "severity": "Medium",
        "is_harmful": True,
        "reason": "Detected personal insult or abusive profanity directed at an author or viewer.",
        "model_version": model_version,
    }
