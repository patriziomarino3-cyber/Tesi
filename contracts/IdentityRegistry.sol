// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * IdentityRegistry
 * - Registra la public key secp256k1 dell'utente on-chain (X||Y, 64 byte).
 * - Accetta anche la chiave uncompressed con prefisso 0x04 (65 byte) e la normalizza a 64.
 * - Consente update/recovery della chiave da parte dello stesso address.
 * - Espone una funzione per derivare l'address dalla public key (keccak256(0x04||X||Y)).
 */
contract IdentityRegistry {
    mapping(address => bytes) public publicKeys; // 64 bytes (X||Y)

    event PublicKeyRegistered(address indexed user, bytes pubKey);
    event PublicKeyUpdated(address indexed user, bytes oldKey, bytes newKey);

    function register(bytes calldata pubKey) external {
        require(publicKeys[msg.sender].length == 0, "Already registered");
        bytes memory norm = _normalize(pubKey);
        publicKeys[msg.sender] = norm;
        emit PublicKeyRegistered(msg.sender, norm);
    }

    function update(bytes calldata newPubKey) external {
        bytes memory old = publicKeys[msg.sender];
        require(old.length != 0, "Not registered");
        bytes memory norm = _normalize(newPubKey);
        publicKeys[msg.sender] = norm;
        emit PublicKeyUpdated(msg.sender, old, norm);
    }

    // Utility: address derivato dalla public key registrata
    function addressFromStoredKey(address user) public view returns (address) {
        bytes memory key = publicKeys[user];
        require(key.length == 64, "No key");
        return _addressFromPubkey(key);
    }

    // ========== internals ==========

    function _normalize(bytes calldata key) internal pure returns (bytes memory out) {
        // accetta 64 byte (X||Y) o 65 byte (0x04||X||Y)
        if (key.length == 64) {
            return key;
        }
        if (key.length == 65 && uint8(key[0]) == 0x04) {
            out = new bytes(64);
            for (uint256 i = 0; i < 64; i++) out[i] = key[i + 1];
            return out;
        }
        revert("Invalid pubkey");
    }

    function _addressFromPubkey(bytes memory key64) internal pure returns (address) {
        // address = last 20 bytes di keccak256(0x04||X||Y)
        bytes memory full = new bytes(65);
        full[0] = 0x04;
        for (uint256 i = 0; i < 64; i++) full[i + 1] = key64[i];
        bytes32 h = keccak256(full);
        return address(uint160(uint256(h)));
    }
}
