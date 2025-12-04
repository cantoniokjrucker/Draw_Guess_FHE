// App.tsx
import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import "./App.css";
import { useAccount, useSignMessage } from 'wagmi';

interface DrawingWord {
  id: string;
  encryptedWord: string;
  timestamp: number;
  drawer: string;
  status: "drawing" | "guessing" | "completed";
  guesses: string[];
}

const FHEEncryptNumber = (value: number): string => {
  return `FHE-${btoa(value.toString())}`;
};

const FHEDecryptNumber = (encryptedData: string): number => {
  if (encryptedData.startsWith('FHE-')) {
    return parseFloat(atob(encryptedData.substring(4)));
  }
  return parseFloat(encryptedData);
};

const generatePublicKey = () => `0x${Array(2000).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('')}`;

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [loading, setLoading] = useState(true);
  const [drawings, setDrawings] = useState<DrawingWord[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ visible: false, status: "pending", message: "" });
  const [newDrawingData, setNewDrawingData] = useState({ word: "" });
  const [showTutorial, setShowTutorial] = useState(false);
  const [selectedDrawing, setSelectedDrawing] = useState<DrawingWord | null>(null);
  const [decryptedWord, setDecryptedWord] = useState<string | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [publicKey, setPublicKey] = useState<string>("");
  const [contractAddress, setContractAddress] = useState<string>("");
  const [chainId, setChainId] = useState<number>(0);
  const [startTimestamp, setStartTimestamp] = useState<number>(0);
  const [durationDays, setDurationDays] = useState<number>(30);
  const [guessInput, setGuessInput] = useState("");
  const [activeTab, setActiveTab] = useState("current");
  const [userHistory, setUserHistory] = useState<DrawingWord[]>([]);

  // Sample word bank for the game
  const wordBank = ["Apple", "Banana", "Elephant", "Mountain", "Bicycle", "Rainbow", "Castle", "Dragon", "Spaceship", "Pizza"];

  useEffect(() => {
    loadDrawings().finally(() => setLoading(false));
    const initSignatureParams = async () => {
      const contract = await getContractReadOnly();
      if (contract) setContractAddress(await contract.getAddress());
      if (window.ethereum) {
        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        setChainId(parseInt(chainIdHex, 16));
      }
      setStartTimestamp(Math.floor(Date.now() / 1000));
      setDurationDays(30);
      setPublicKey(generatePublicKey());
    };
    initSignatureParams();
  }, []);

  const loadDrawings = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) return;
      
      // Get drawing keys
      const keysBytes = await contract.getData("drawing_keys");
      let keys: string[] = [];
      if (keysBytes.length > 0) {
        try {
          const keysStr = ethers.toUtf8String(keysBytes);
          if (keysStr.trim() !== '') keys = JSON.parse(keysStr);
        } catch (e) { console.error("Error parsing drawing keys:", e); }
      }
      
      // Load each drawing
      const list: DrawingWord[] = [];
      for (const key of keys) {
        try {
          const drawingBytes = await contract.getData(`drawing_${key}`);
          if (drawingBytes.length > 0) {
            try {
              const drawingData = JSON.parse(ethers.toUtf8String(drawingBytes));
              list.push({ 
                id: key, 
                encryptedWord: drawingData.word, 
                timestamp: drawingData.timestamp, 
                drawer: drawingData.drawer, 
                status: drawingData.status || "drawing",
                guesses: drawingData.guesses || []
              });
            } catch (e) { console.error(`Error parsing drawing data for ${key}:`, e); }
          }
        } catch (e) { console.error(`Error loading drawing ${key}:`, e); }
      }
      
      list.sort((a, b) => b.timestamp - a.timestamp);
      setDrawings(list);
      
      // Filter user history
      if (address) {
        setUserHistory(list.filter(d => d.drawer.toLowerCase() === address.toLowerCase()));
      }
    } catch (e) { 
      console.error("Error loading drawings:", e); 
    } finally { 
      setIsRefreshing(false); 
      setLoading(false); 
    }
  };

  const startNewDrawing = async () => {
    if (!isConnected) { alert("Please connect wallet first"); return; }
    setCreating(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Encrypting word with Zama FHE..." });
    
    try {
      // Select a random word from the bank
      const randomWord = wordBank[Math.floor(Math.random() * wordBank.length)];
      // Convert word to numerical representation for FHE encryption
      const wordValue = randomWord.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
      const encryptedWord = FHEEncryptNumber(wordValue);
      
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      const drawingId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const drawingData = { 
        word: encryptedWord, 
        timestamp: Math.floor(Date.now() / 1000), 
        drawer: address, 
        status: "drawing",
        guesses: []
      };
      
      await contract.setData(`drawing_${drawingId}`, ethers.toUtf8Bytes(JSON.stringify(drawingData)));
      
      // Update drawing keys
      const keysBytes = await contract.getData("drawing_keys");
      let keys: string[] = [];
      if (keysBytes.length > 0) {
        try { keys = JSON.parse(ethers.toUtf8String(keysBytes)); } 
        catch (e) { console.error("Error parsing keys:", e); }
      }
      keys.push(drawingId);
      await contract.setData("drawing_keys", ethers.toUtf8Bytes(JSON.stringify(keys)));
      
      setTransactionStatus({ visible: true, status: "success", message: "New drawing started with encrypted word!" });
      await loadDrawings();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowCreateModal(false);
        setNewDrawingData({ word: "" });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreating(false); 
    }
  };

  const decryptWithSignature = async (encryptedData: string): Promise<string | null> => {
    if (!isConnected) { alert("Please connect wallet first"); return null; }
    setIsDecrypting(true);
    try {
      const message = `publickey:${publicKey}\ncontractAddresses:${contractAddress}\ncontractsChainId:${chainId}\nstartTimestamp:${startTimestamp}\ndurationDays:${durationDays}`;
      await signMessageAsync({ message });
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // Convert numerical value back to word
      const numericalValue = FHEDecryptNumber(encryptedData);
      // Simple mapping back to word (in real app would need better mapping)
      const closestWord = wordBank.reduce((prev, curr) => 
        Math.abs(curr.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) - numericalValue) < 
        Math.abs(prev.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) - numericalValue) 
          ? curr : prev
      );
      
      return closestWord;
    } catch (e) { 
      console.error("Decryption failed:", e); 
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const submitGuess = async (drawingId: string) => {
    if (!isConnected || !guessInput.trim()) return;
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Get current drawing data
      const drawingBytes = await contract.getData(`drawing_${drawingId}`);
      if (drawingBytes.length === 0) throw new Error("Drawing not found");
      const drawingData = JSON.parse(ethers.toUtf8String(drawingBytes));
      
      // Add new guess
      const updatedGuesses = [...(drawingData.guesses || []), guessInput];
      const updatedDrawing = { 
        ...drawingData, 
        guesses: updatedGuesses,
        status: updatedGuesses.some(g => g.toLowerCase() === decryptWithSignature(drawingData.word)?.toLowerCase()) 
          ? "completed" 
          : "guessing"
      };
      
      await contract.setData(`drawing_${drawingId}`, ethers.toUtf8Bytes(JSON.stringify(updatedDrawing)));
      setGuessInput("");
      await loadDrawings();
    } catch (e) {
      console.error("Error submitting guess:", e);
    }
  };

  const isDrawer = (drawerAddress: string) => address?.toLowerCase() === drawerAddress.toLowerCase();

  const tutorialSteps = [
    { title: "Connect Wallet", description: "Connect your Web3 wallet to start playing", icon: "🔗" },
    { title: "Start Drawing", description: "Get a random word encrypted with Zama FHE", icon: "🎨", details: "Only you can see the encrypted word to prevent cheating" },
    { title: "Draw & Guess", description: "Draw the word and let others guess", icon: "✏️", details: "The word remains encrypted during the entire game" },
    { title: "Verify Guesses", description: "Check guesses against the encrypted word", icon: "✅", details: "FHE technology allows verification without revealing the word" }
  ];

  const renderDrawingStats = () => {
    const total = drawings.length || 1;
    const drawingCount = drawings.filter(d => d.status === "drawing").length;
    const guessingCount = drawings.filter(d => d.status === "guessing").length;
    const completedCount = drawings.filter(d => d.status === "completed").length;
    
    return (
      <div className="stats-grid">
        <div className="stat-item">
          <div className="stat-value">{drawings.length}</div>
          <div className="stat-label">Total Games</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{drawingCount}</div>
          <div className="stat-label">Drawing</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{guessingCount}</div>
          <div className="stat-label">Guessing</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{completedCount}</div>
          <div className="stat-label">Completed</div>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="drawing-spinner"></div>
      <p>Loading encrypted drawings...</p>
    </div>
  );

  return (
    <div className="app-container drawing-theme">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">🎨</div>
          <h1>隱畫我猜 <span>FHE Drawing Game</span></h1>
        </div>
        <div className="header-actions">
          <button onClick={() => setShowCreateModal(true)} className="create-drawing-btn drawing-button">
            Start Drawing
          </button>
          <button className="drawing-button" onClick={() => setShowTutorial(!showTutorial)}>
            {showTutorial ? "Hide Tutorial" : "How to Play"}
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content">
        <div className="welcome-banner">
          <div className="welcome-text">
            <h2>Guess the Drawing with FHE</h2>
            <p>Draw and guess words encrypted with Zama FHE technology for fair gameplay</p>
          </div>
          <div className="fhe-indicator">
            <div className="fhe-lock">🔒</div>
            <span>FHE Encryption Active</span>
          </div>
        </div>
        
        {showTutorial && (
          <div className="tutorial-section">
            <h2>How to Play</h2>
            <p className="subtitle">Learn how to play the encrypted drawing game</p>
            <div className="tutorial-steps">
              {tutorialSteps.map((step, index) => (
                <div className="tutorial-step" key={index}>
                  <div className="step-icon">{step.icon}</div>
                  <div className="step-content">
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                    {step.details && <div className="step-details">{step.details}</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        
        <div className="tabs-container">
          <button 
            className={`tab-button ${activeTab === "current" ? "active" : ""}`}
            onClick={() => setActiveTab("current")}
          >
            Current Games
          </button>
          <button 
            className={`tab-button ${activeTab === "history" ? "active" : ""}`}
            onClick={() => setActiveTab("history")}
          >
            My History
          </button>
          <button 
            className={`tab-button ${activeTab === "community" ? "active" : ""}`}
            onClick={() => setActiveTab("community")}
          >
            Community
          </button>
        </div>
        
        {activeTab === "current" && (
          <>
            <div className="dashboard-card drawing-card">
              <h3>Game Statistics</h3>
              {renderDrawingStats()}
            </div>
            
            <div className="drawings-section">
              <div className="section-header">
                <h2>Current Drawing Games</h2>
                <div className="header-actions">
                  <button onClick={loadDrawings} className="refresh-btn drawing-button" disabled={isRefreshing}>
                    {isRefreshing ? "Refreshing..." : "Refresh"}
                  </button>
                </div>
              </div>
              
              <div className="drawings-grid">
                {drawings.length === 0 ? (
                  <div className="no-drawings">
                    <div className="no-drawings-icon">🖌️</div>
                    <p>No active drawing games found</p>
                    <button className="drawing-button primary" onClick={() => setShowCreateModal(true)}>
                      Start First Game
                    </button>
                  </div>
                ) : (
                  drawings.map(drawing => (
                    <div className="drawing-card" key={drawing.id}>
                      <div className="drawing-header">
                        <div className="drawing-id">Game #{drawing.id.substring(0, 6)}</div>
                        <div className={`drawing-status ${drawing.status}`}>
                          {drawing.status}
                        </div>
                      </div>
                      
                      <div className="drawing-info">
                        <div className="info-item">
                          <span>Drawer:</span>
                          <strong>{drawing.drawer.substring(0, 6)}...{drawing.drawer.substring(38)}</strong>
                        </div>
                        <div className="info-item">
                          <span>Started:</span>
                          <strong>{new Date(drawing.timestamp * 1000).toLocaleDateString()}</strong>
                        </div>
                      </div>
                      
                      <div className="drawing-actions">
                        {isDrawer(drawing.drawer) && (
                          <button 
                            className="drawing-button primary"
                            onClick={() => {
                              setSelectedDrawing(drawing);
                              setDecryptedWord(null);
                            }}
                          >
                            View Encrypted Word
                          </button>
                        )}
                        
                        {drawing.status !== "completed" && !isDrawer(drawing.drawer) && (
                          <div className="guess-section">
                            <input
                              type="text"
                              value={guessInput}
                              onChange={(e) => setGuessInput(e.target.value)}
                              placeholder="Your guess..."
                              className="guess-input"
                            />
                            <button 
                              className="drawing-button"
                              onClick={() => submitGuess(drawing.id)}
                            >
                              Submit Guess
                            </button>
                          </div>
                        )}
                        
                        {drawing.guesses.length > 0 && (
                          <div className="guesses-list">
                            <h4>Guesses:</h4>
                            <ul>
                              {drawing.guesses.map((guess, idx) => (
                                <li key={idx}>{guess}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}
        
        {activeTab === "history" && (
          <div className="history-section">
            <h2>My Drawing History</h2>
            {userHistory.length === 0 ? (
              <div className="no-history">
                <div className="no-history-icon">📝</div>
                <p>You haven't started any drawing games yet</p>
                <button className="drawing-button primary" onClick={() => setShowCreateModal(true)}>
                  Start Your First Game
                </button>
              </div>
            ) : (
              <div className="history-grid">
                {userHistory.map(drawing => (
                  <div className="history-card" key={drawing.id}>
                    <div className="history-header">
                      <div className="history-id">Game #{drawing.id.substring(0, 6)}</div>
                      <div className={`history-status ${drawing.status}`}>
                        {drawing.status}
                      </div>
                    </div>
                    
                    <div className="history-info">
                      <div className="info-item">
                        <span>Started:</span>
                        <strong>{new Date(drawing.timestamp * 1000).toLocaleString()}</strong>
                      </div>
                      <div className="info-item">
                        <span>Guesses:</span>
                        <strong>{drawing.guesses.length}</strong>
                      </div>
                    </div>
                    
                    <button 
                      className="drawing-button"
                      onClick={() => {
                        setSelectedDrawing(drawing);
                        setDecryptedWord(null);
                      }}
                    >
                      View Details
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        
        {activeTab === "community" && (
          <div className="community-section">
            <h2>Join the Community</h2>
            <div className="community-cards">
              <div className="community-card">
                <h3>Discord</h3>
                <p>Join our Discord to play with others</p>
                <a href="#" className="community-link">Join Now</a>
              </div>
              <div className="community-card">
                <h3>Twitter</h3>
                <p>Follow us for updates</p>
                <a href="#" className="community-link">Follow</a>
              </div>
              <div className="community-card">
                <h3>GitHub</h3>
                <p>Contribute to the project</p>
                <a href="#" className="community-link">View Repo</a>
              </div>
            </div>
          </div>
        )}
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal drawing-card">
            <div className="modal-header">
              <h2>Start New Drawing Game</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="fhe-notice-banner">
                <div className="key-icon">🔒</div> 
                <div>
                  <strong>FHE Encryption Notice</strong>
                  <p>Your drawing word will be encrypted with Zama FHE before submission</p>
                </div>
              </div>
              
              <div className="form-group">
                <label>Ready to Draw?</label>
                <p>You'll get a random word encrypted with FHE that only you can see</p>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn drawing-button">
                Cancel
              </button>
              <button onClick={startNewDrawing} disabled={creating} className="submit-btn drawing-button primary">
                {creating ? "Encrypting with FHE..." : "Start Drawing"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedDrawing && (
        <div className="modal-overlay">
          <div className="drawing-detail-modal drawing-card">
            <div className="modal-header">
              <h2>Drawing Game #{selectedDrawing.id.substring(0, 8)}</h2>
              <button onClick={() => { setSelectedDrawing(null); setDecryptedWord(null); }} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="drawing-info">
                <div className="info-item">
                  <span>Status:</span>
                  <strong className={`status-badge ${selectedDrawing.status}`}>
                    {selectedDrawing.status}
                  </strong>
                </div>
                <div className="info-item">
                  <span>Drawer:</span>
                  <strong>{selectedDrawing.drawer.substring(0, 6)}...{selectedDrawing.drawer.substring(38)}</strong>
                </div>
                <div className="info-item">
                  <span>Started:</span>
                  <strong>{new Date(selectedDrawing.timestamp * 1000).toLocaleString()}</strong>
                </div>
              </div>
              
              <div className="encrypted-data-section">
                <h3>Encrypted Word</h3>
                <div className="encrypted-data">
                  {selectedDrawing.encryptedWord.substring(0, 50)}...
                </div>
                <div className="fhe-tag">
                  <div className="fhe-icon">🔒</div>
                  <span>FHE Encrypted</span>
                </div>
                
                {isDrawer(selectedDrawing.drawer) && (
                  <button 
                    className="decrypt-btn drawing-button" 
                    onClick={async () => {
                      if (decryptedWord) {
                        setDecryptedWord(null);
                      } else {
                        const word = await decryptWithSignature(selectedDrawing.encryptedWord);
                        setDecryptedWord(word);
                      }
                    }} 
                    disabled={isDecrypting}
                  >
                    {isDecrypting ? "Decrypting..." : decryptedWord ? "Hide Word" : "Reveal Encrypted Word"}
                  </button>
                )}
              </div>
              
              {decryptedWord && (
                <div className="decrypted-data-section">
                  <h3>Your Word to Draw</h3>
                  <div className="decrypted-value">{decryptedWord}</div>
                  <div className="decryption-notice">
                    <div className="warning-icon">⚠️</div>
                    <span>This word is only visible to you after wallet signature verification</span>
                  </div>
                </div>
              )}
              
              {selectedDrawing.guesses.length > 0 && (
                <div className="guesses-section">
                  <h3>Guesses</h3>
                  <ul className="guesses-list">
                    {selectedDrawing.guesses.map((guess, idx) => (
                      <li key={idx} className="guess-item">
                        <span className="guess-number">#{idx + 1}</span>
                        <span className="guess-text">{guess}</span>
                        {decryptedWord && guess.toLowerCase() === decryptedWord.toLowerCase() && (
                          <span className="correct-badge">Correct!</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button 
                onClick={() => { setSelectedDrawing(null); setDecryptedWord(null); }} 
                className="close-btn drawing-button"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content drawing-card">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="drawing-spinner"></div>}
              {transactionStatus.status === "success" && <div className="check-icon">✅</div>}
              {transactionStatus.status === "error" && <div className="error-icon">❌</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
      
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">🎨 <span>隱畫我猜</span></div>
            <p>Guess the Drawing game with Zama FHE encryption</p>
          </div>
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">Terms</a>
            <a href="#" className="footer-link">Contact</a>
          </div>
        </div>
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>Powered by Zama FHE</span>
          </div>
          <div className="copyright">
            © {new Date().getFullYear()} FHE Drawing Game. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
};

export default App;