pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract DrawGuessFHE is SepoliaConfig {
    using FHE for euint32;
    using FHE for ebool;

    error NotOwner();
    error NotProvider();
    error Paused();
    error InvalidState();
    error RateLimited();
    error BatchClosed();
    error BatchFull();
    error InvalidBatch();
    error InvalidRequest();
    error StaleWrite();
    error NotInitialized();
    error InvalidDecryption();

    event ProviderAdded(address indexed provider);
    event ProviderRemoved(address indexed provider);
    event Paused();
    event Unpaused();
    event CooldownUpdated(uint256 newCooldown);
    event BatchOpened(uint256 indexed batchId);
    event BatchClosed(uint256 indexed batchId);
    event DrawingSubmitted(address indexed artist, uint256 indexed batchId, bytes32 encryptedWord);
    event GuessSubmitted(address indexed guesser, uint256 indexed batchId, bytes32 encryptedGuess);
    event DecryptionRequested(uint256 indexed requestId, uint256 indexed batchId, bytes32[] cts, bytes32 stateHash);
    event DecryptionComplete(uint256 indexed requestId, uint256 indexed batchId, uint256 score, bool match);
    event BatchResult(uint256 indexed batchId, uint256 score, bool match);

    bool public paused;
    uint256 public cooldownSeconds;
    uint256 public constant MIN_INTERVAL = 10 seconds;
    uint256 public currentBatchId;
    uint256 public modelVersion;

    mapping(address => bool) public isProvider;
    mapping(address => uint256) public lastActionAt;
    mapping(uint256 => Batch) public batches;
    mapping(uint256 => DecryptionContext) public decryptionContexts;

    struct Batch {
        bool active;
        uint256 modelVersion;
        euint32 encryptedScore;
        euint32 encryptedWord;
        euint32 encryptedGuess;
        mapping(address => bool) hasDrawn;
        mapping(address => bool) hasGuessed;
    }

    struct DecryptionContext {
        uint256 batchId;
        uint256 modelVersion;
        bytes32 stateHash;
        bool processed;
        address requester;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyProvider() {
        if (!isProvider[msg.sender]) revert NotProvider();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert Paused();
        _;
    }

    modifier checkCooldown() {
        if (block.timestamp < lastActionAt[msg.sender] + cooldownSeconds) {
            revert RateLimited();
        }
        lastActionAt[msg.sender] = block.timestamp;
        _;
    }

    constructor() {
        owner = msg.sender;
        cooldownSeconds = 30 seconds;
        modelVersion = 1;
        _openNewBatch();
    }

    function setCooldown(uint256 newCooldown) external onlyOwner {
        if (newCooldown < MIN_INTERVAL) revert InvalidState();
        cooldownSeconds = newCooldown;
        emit CooldownUpdated(newCooldown);
    }

    function addProvider(address provider) external onlyOwner {
        isProvider[provider] = true;
        emit ProviderAdded(provider);
    }

    function removeProvider(address provider) external onlyOwner {
        isProvider[provider] = false;
        emit ProviderRemoved(provider);
    }

    function pause() external onlyOwner {
        paused = true;
        emit Paused();
    }

    function unpause() external onlyOwner {
        paused = false;
        emit Unpaused();
    }

    function openNewBatch() external onlyOwner {
        _openNewBatch();
    }

    function closeCurrentBatch() external onlyOwner {
        if (!batches[currentBatchId].active) revert BatchClosed();
        batches[currentBatchId].active = false;
        emit BatchClosed(currentBatchId);
    }

    function submitDrawing(euint32 encryptedWord) external onlyProvider whenNotPaused checkCooldown {
        if (!batches[currentBatchId].active) revert BatchClosed();
        if (batches[currentBatchId].hasDrawn[msg.sender]) revert InvalidState();

        _initIfNeeded(batches[currentBatchId].encryptedWord);
        batches[currentBatchId].encryptedWord = FHE.add(
            batches[currentBatchId].encryptedWord,
            encryptedWord
        );
        batches[currentBatchId].hasDrawn[msg.sender] = true;

        emit DrawingSubmitted(msg.sender, currentBatchId, FHE.toBytes32(encryptedWord));
    }

    function submitGuess(euint32 encryptedGuess) external whenNotPaused checkCooldown {
        if (!batches[currentBatchId].active) revert BatchClosed();
        if (batches[currentBatchId].hasGuessed[msg.sender]) revert InvalidState();

        _initIfNeeded(batches[currentBatchId].encryptedGuess);
        batches[currentBatchId].encryptedGuess = FHE.add(
            batches[currentBatchId].encryptedGuess,
            encryptedGuess
        );
        batches[currentBatchId].hasGuessed[msg.sender] = true;

        emit GuessSubmitted(msg.sender, currentBatchId, FHE.toBytes32(encryptedGuess));
    }

    function requestBatchDecryption(uint256 batchId) external whenNotPaused checkCooldown {
        if (batchId > currentBatchId) revert InvalidBatch();
        Batch storage batch = batches[batchId];
        if (batch.active) revert InvalidState();

        _requireInitialized(batch.encryptedWord, "encryptedWord");
        _requireInitialized(batch.encryptedGuess, "encryptedGuess");

        bytes32[] memory cts = new bytes32[](2);
        cts[0] = FHE.toBytes32(batch.encryptedWord);
        cts[1] = FHE.toBytes32(batch.encryptedGuess);

        bytes32 stateHash = _hashCiphertexts(cts);
        uint256 requestId = FHE.requestDecryption(cts, this.onDecryptionComplete.selector);

        decryptionContexts[requestId] = DecryptionContext({
            batchId: batchId,
            modelVersion: batch.modelVersion,
            stateHash: stateHash,
            processed: false,
            requester: msg.sender
        });

        emit DecryptionRequested(requestId, batchId, cts, stateHash);
    }

    function onDecryptionComplete(uint256 requestId, bytes memory cleartexts, bytes memory proof) public {
        if (decryptionContexts[requestId].processed) revert InvalidRequest();

        DecryptionContext storage ctx = decryptionContexts[requestId];
        Batch storage batch = batches[ctx.batchId];

        // Rebuild ciphertexts from storage in the same order
        bytes32[] memory cts = new bytes32[](2);
        cts[0] = FHE.toBytes32(batch.encryptedWord);
        cts[1] = FHE.toBytes32(batch.encryptedGuess);

        // Verify state consistency
        bytes32 currHash = _hashCiphertexts(cts);
        if (currHash != ctx.stateHash) revert InvalidDecryption();

        // Verify proof
        FHE.checkSignatures(requestId, cleartexts, proof);

        // Decode cleartexts in the same order
        (uint32 word, uint32 guess) = abi.decode(cleartexts, (uint32, uint32));

        // Compute score and match
        uint256 score = (word == guess) ? 1 : 0;
        bool match = (word == guess);

        // Update batch result
        batch.encryptedScore = FHE.asEuint32(score);

        // Mark processed and emit events
        ctx.processed = true;
        emit DecryptionComplete(requestId, ctx.batchId, score, match);
        emit BatchResult(ctx.batchId, score, match);
    }

    function _openNewBatch() internal {
        currentBatchId++;
        batches[currentBatchId] = Batch({
            active: true,
            modelVersion: modelVersion,
            encryptedScore: FHE.asEuint32(0),
            encryptedWord: FHE.asEuint32(0),
            encryptedGuess: FHE.asEuint32(0)
        });
        emit BatchOpened(currentBatchId);
    }

    function _hashCiphertexts(bytes32[] memory cts) internal pure returns (bytes32) {
        return keccak256(abi.encode(cts, address(this)));
    }

    function _initIfNeeded(euint32 x) internal pure returns (euint32) {
        if (!FHE.isInitialized(x)) {
            x = FHE.asEuint32(0);
        }
        return x;
    }

    function _requireInitialized(euint32 x, string memory tag) internal pure {
        if (!FHE.isInitialized(x)) {
            revert NotInitialized();
        }
    }
}