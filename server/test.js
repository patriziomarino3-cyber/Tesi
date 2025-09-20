// server/test.js  (con "type": "module" va bene l'import)
import { ethers } from "ethers";


const addr = "0xddf07a86a5d1116960cc25bf62b014e81f75ee9b";

console.log("Checksummed:", ethers.getAddress(addr));
