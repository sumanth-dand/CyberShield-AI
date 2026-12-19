import json
from pathlib import Path
from typing import Any, Dict
from web3 import Web3
from ..config import settings

ABI_PATH = Path(__file__).resolve().parents[3] / "blockchain" / "artifacts" / "EvidenceRegistry.abi.json"


def _get_contract():
    if not (settings.GANACHE_RPC_URL and settings.GANACHE_PRIVATE_KEY and settings.EVIDENCE_CONTRACT_ADDRESS):
        return None, None, None
    w3 = Web3(Web3.HTTPProvider(settings.GANACHE_RPC_URL))
    if not w3.is_connected():
        return None, None, None
    abi = json.loads(ABI_PATH.read_text(encoding="utf-8"))
    account = w3.eth.account.from_key(settings.GANACHE_PRIVATE_KEY)
    contract = w3.eth.contract(
        address=Web3.to_checksum_address(settings.EVIDENCE_CONTRACT_ADDRESS),
        abi=abi,
    )
    return w3, account, contract


def register_hash_on_ganache(case_id: str, sha256_hex: str) -> Dict[str, Any]:
    w3, account, contract = _get_contract()
    if w3 is None:
        raise RuntimeError("Ganache RPC is not configured or unreachable.")

    bytes32_hash = Web3.to_bytes(hexstr="0x" + sha256_hex)
    nonce = w3.eth.get_transaction_count(account.address)
    tx = contract.functions.registerEvidence(case_id, bytes32_hash).build_transaction(
        {
            "from": account.address,
            "nonce": nonce,
            "gas": 300_000,
            "gasPrice": w3.eth.gas_price,
        }
    )
    signed = w3.eth.account.sign_transaction(tx, private_key=settings.GANACHE_PRIVATE_KEY)
    tx_hash = w3.eth.send_raw_transaction(signed.raw_transaction)
    receipt = w3.eth.wait_for_transaction_receipt(tx_hash)
    return {
        "tx_hash": receipt.transactionHash.hex(),
        "block_number": receipt.blockNumber,
        "status": "registered",
    }


def verify_hash_on_ganache(case_id: str, sha256_hex: str) -> Dict[str, Any]:
    w3, _, contract = _get_contract()
    if w3 is None:
        raise RuntimeError("Ganache RPC is not configured or unreachable.")

    bytes32_hash = Web3.to_bytes(hexstr="0x" + sha256_hex)
    matches, timestamp, registrar = contract.functions.verifyEvidence(case_id, bytes32_hash).call()
    return {
        "matches": bool(matches),
        "timestamp": int(timestamp),
        "registrar": registrar,
    }
