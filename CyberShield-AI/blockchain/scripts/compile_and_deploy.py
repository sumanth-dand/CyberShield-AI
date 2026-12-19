"""
Compiles EvidenceRegistry.sol with py-solc-x and deploys to a local Ganache node.
Requires environment variables:
  GANACHE_RPC_URL (e.g. http://127.0.0.1:7545)
  GANACHE_PRIVATE_KEY (deployer account private key — never commit to VCS)
"""

import json
import os
from pathlib import Path
from solcx import compile_standard, install_solc
from web3 import Web3

SOLC_VERSION = "0.8.20"
BASE_DIR = Path(__file__).resolve().parent.parent
CONTRACT_PATH = BASE_DIR / "contracts" / "EvidenceRegistry.sol"
ARTIFACTS_DIR = BASE_DIR / "artifacts"
ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)


def main() -> None:
    rpc_url = os.environ.get("GANACHE_RPC_URL", "http://127.0.0.1:7545")
    private_key = os.environ.get("GANACHE_PRIVATE_KEY")
    if not private_key:
        raise RuntimeError("Set GANACHE_PRIVATE_KEY in environment before deploying.")

    install_solc(SOLC_VERSION)
    source = CONTRACT_PATH.read_text(encoding="utf-8")

    compiled = compile_standard(
        {
            "language": "Solidity",
            "sources": {"EvidenceRegistry.sol": {"content": source}},
            "settings": {
                "outputSelection": {
                    "*": {
                        "*": ["abi", "metadata", "evm.bytecode", "evm.sourceMap"]
                    }
                }
            },
        },
        solc_version=SOLC_VERSION,
    )

    contract_data = compiled["contracts"]["EvidenceRegistry.sol"]["EvidenceRegistry"]
    abi = contract_data["abi"]
    bytecode = contract_data["evm"]["bytecode"]["object"]

    (ARTIFACTS_DIR / "EvidenceRegistry.abi.json").write_text(
        json.dumps(abi, indent=2), encoding="utf-8"
    )
    (ARTIFACTS_DIR / "EvidenceRegistry.bytecode.txt").write_text(bytecode, encoding="utf-8")

    w3 = Web3(Web3.HTTPProvider(rpc_url))
    if not w3.is_connected():
        raise ConnectionError(f"Unable to connect to Ganache RPC at {rpc_url}")

    account = w3.eth.account.from_key(private_key)
    EvidenceContract = w3.eth.contract(abi=abi, bytecode=bytecode)

    nonce = w3.eth.get_transaction_count(account.address)
    tx = EvidenceContract.constructor().build_transaction(
        {
            "from": account.address,
            "nonce": nonce,
            "gas": 2_000_000,
            "gasPrice": w3.eth.gas_price,
        }
    )
    signed = w3.eth.account.sign_transaction(tx, private_key=private_key)
    tx_hash = w3.eth.send_raw_transaction(signed.raw_transaction)
    receipt = w3.eth.wait_for_transaction_receipt(tx_hash)

    deployment_info = {
        "contract_address": receipt.contractAddress,
        "deployer": account.address,
        "tx_hash": receipt.transactionHash.hex(),
        "block_number": receipt.blockNumber,
    }
    (ARTIFACTS_DIR / "deployment.json").write_text(
        json.dumps(deployment_info, indent=2), encoding="utf-8"
    )
    print("Deployed EvidenceRegistry:", json.dumps(deployment_info, indent=2))


if __name__ == "__main__":
    main()
