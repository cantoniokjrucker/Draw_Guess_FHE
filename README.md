# Encrypted Drawing Guess: A Fun Filled FHE Game 🎨🤔

Encrypted Drawing Guess is an innovative "Guess the Drawing" game that employs **Zama's Fully Homomorphic Encryption (FHE)** technology to ensure a fair and secure gaming experience. Players can enjoy a creative fusion of art and guessing, where the keywords for drawing are encrypted, allowing only the artist to see them. This unique approach guarantees that the guessing remains unbiased and prevents any leakage of clues.

## Why This Matters

In traditional drawing games, players often struggle with ensuring a level playing field, as the clues can inadvertently be disclosed, leading to unfair advantages. The thrill of the game diminishes when the outcome lacks integrity. Encrypted Drawing Guess addresses this issue by ensuring that only the illustrator knows the word they are tasked with drawing, creating an atmosphere of excitement and challenge.

## How Zama's FHE Revolutionizes Gaming

Using **Zama's open-source libraries** such as **Concrete** and the **zama-fhe SDK**, Encrypted Drawing Guess implements a robust encryption mechanism. This technology allows the drawing individual to see the prompts while the audience interacts in real-time without access to sensitive information. The use of Fully Homomorphic Encryption guarantees that even if the encrypted data is intercepted, the content remains secure and confidential.

## Key Features 🌟

- **Encrypted Drawing Prompts**: Illustrators receive encrypted keywords, ensuring no one else can view them.
- **Fair Gameplay**: The integrity of the guessing process is upheld as secret clues are protected.
- **Decentralized Platform Compatibility**: Designed for applications in decentralized live streaming or social platforms.
- **Engaging Social Play**: Simple, entertaining mechanics suitable for parties or casual gatherings, fostering creativity and fun.

## Tech Stack ⚙️

- **Zama FHE SDK**: Primary technology for confidential computing.
- **Node.js**: Server-side runtime for JavaScript.
- **Hardhat/Foundry**: Frameworks for Ethereum development.
- **Solidity**: Programming language for writing smart contracts.
- **React**: JavaScript library for building user interfaces.

## Directory Structure 📁

```plaintext
/Drawing_Guess_FHE
├── contracts
│   └── Draw_Guess_FHE.sol
├── src
│   ├── App.js
│   └── index.js
├── scripts
│   └── deploy.js
├── test
│   └── DrawGuess.test.js
├── package.json
└── hardhat.config.js
```

## Installation Guide 🛠️

Before running the game, ensure you have the following prerequisites:

1. **Node.js**: Required for running JavaScript applications. 
2. **Hardhat/Foundry**: Frameworks for smart contract development.

Follow these instructions to set up the project:

1. Download the project files to your local machine.
2. Open your terminal and navigate to the project directory.
3. Run the following command to install dependencies, including the Zama FHE libraries:

   ```bash
   npm install
   ```

## Build & Run Instructions 🚀

To compile and run the game, follow these steps:

1. **Compile the Smart Contract**: Use the command below to compile the Solidity smart contract.

   ```bash
   npx hardhat compile
   ```

2. **Deploy the Contract**: Deploy the contract to your local blockchain.

   ```bash
   npx hardhat run scripts/deploy.js
   ```

3. **Run the Game**: Start the application using:

   ```bash
   npm start
   ```

4. Open your browser and navigate to the local server to join the game!

## Example Code Snippet 🔍

Here’s a glimpse of how to integrate the FHE functionalities in your game logic:

```javascript
import { encrypt, decrypt } from 'zama-fhe-sdk';

// Sample function to encrypt drawing words
function getEncryptedWord(word) {
    const encryptedWord = encrypt(word);
    return encryptedWord;
}

// Sample function to decrypt drawing words for the artist
function revealWord(encryptedWord) {
    const decryptedWord = decrypt(encryptedWord);
    return decryptedWord;
}
```

This code snippet shows how a word can be encrypted before being assigned to the drawing player while allowing the artist to decrypt it for drawing.

## Acknowledgements 🙏

**Powered by Zama**: A heartfelt thank you to the Zama team for their pioneering work in Fully Homomorphic Encryption and for providing the open-source tools that empower us to build secure blockchain applications. Your contributions are invaluable in facilitating a new era of secure and confidential online interactions!

---

Join us in transforming the way we play drawing games—securely, fairly, and creatively! Experience the excitement of Encrypted Drawing Guess, where your imagination is the only limit!
