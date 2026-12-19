// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title EvidenceRegistry
 * @notice Anchors off-chain SHA-256 digital evidence digests and case references
 *         for the CyberShield AI academic research prototype.
 * @dev Never stores raw comment text, personal identities, IP addresses, or PII on-chain.
 */
contract EvidenceRegistry {
    struct EvidenceRecord {
        bytes32 evidenceHash;
        uint256 timestamp;
        address registrar;
        bool exists;
    }

    address public owner;
    mapping(address => bool) public authorizedRegistrars;
    mapping(string => EvidenceRecord) private records;

    event RegistrarAuthorized(address indexed account, bool status);
    event EvidenceRegistered(
        string indexed caseIdIndex,
        string caseId,
        bytes32 evidenceHash,
        uint256 timestamp,
        address indexed registrar
    );

    modifier onlyOwner() {
        require(msg.sender == owner, "Caller is not contract owner");
        _;
    }

    modifier onlyAuthorized() {
        require(
            msg.sender == owner || authorizedRegistrars[msg.sender],
            "Caller is not authorized to register evidence"
        );
        _;
    }

    constructor() {
        owner = msg.sender;
        authorizedRegistrars[msg.sender] = true;
    }

    function setRegistrar(address account, bool status) external onlyOwner {
        require(account != address(0), "Invalid address");
        authorizedRegistrars[account] = status;
        emit RegistrarAuthorized(account, status);
    }

    function registerEvidence(string calldata caseId, bytes32 evidenceHash) external onlyAuthorized {
        require(bytes(caseId).length > 0, "Case ID cannot be empty");
        require(evidenceHash != bytes32(0), "Evidence hash cannot be zero");
        require(!records[caseId].exists, "Duplicate case ID registration blocked");

        records[caseId] = EvidenceRecord({
            evidenceHash: evidenceHash,
            timestamp: block.timestamp,
            registrar: msg.sender,
            exists: true
        });

        emit EvidenceRegistered(caseId, caseId, evidenceHash, block.timestamp, msg.sender);
    }

    function verifyEvidence(
        string calldata caseId,
        bytes32 evidenceHash
    ) external view returns (bool matches, uint256 timestamp, address registrar) {
        EvidenceRecord memory rec = records[caseId];
        if (!rec.exists) {
            return (false, 0, address(0));
        }
        return (rec.evidenceHash == evidenceHash, rec.timestamp, rec.registrar);
    }

    function getEvidence(
        string calldata caseId
    ) external view returns (bytes32 evidenceHash, uint256 timestamp, address registrar, bool exists) {
        EvidenceRecord memory rec = records[caseId];
        return (rec.evidenceHash, rec.timestamp, rec.registrar, rec.exists);
    }
}
