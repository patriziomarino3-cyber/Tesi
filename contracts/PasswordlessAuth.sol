// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title PasswordlessAuth
/// @notice Autenticazione “passwordless” via firma ECDSA.
/// @dev Flusso tipico lato client:
///  1) bytes32 h = await contract.getMessageHash("Login attempt");
///  2) signature = await signer.signMessage(ethers.getBytes(h)); // personal_sign con prefix
///  3) parse sig => v,r,s  e chiama authenticate(h, v, r, s)
contract PasswordlessAuth {
    /// -----------------------------------------------------------------------
    /// Storage
    /// -----------------------------------------------------------------------

    /// @dev Stato di autenticazione per utente.
    mapping(address => bool) private _isAuth;

    /// -----------------------------------------------------------------------
    /// Eventi
    /// -----------------------------------------------------------------------

    event Authenticated(address indexed user, bytes32 messageHash);
    event Revoked(address indexed user);

    /// -----------------------------------------------------------------------
    /// View
    /// -----------------------------------------------------------------------

    /// @notice Ritorna lo stato di autenticazione di un utente.
    function checkStatus(address user) external view returns (bool) {
        return _isAuth[user];
    }

    /// @notice Restituisce l’hash del messaggio (da firmare poi con personal_sign).
    /// @dev Lato client firmerai `getBytes(messageHash)` quindi ON-CHAIN useremo
    ///      `toEthSignedMessageHash(messageHash)` per la recovery.
    function getMessageHash(string memory message) external pure returns (bytes32) {
        return keccak256(abi.encodePacked(message));
    }

    /// -----------------------------------------------------------------------
    /// Azioni
    /// -----------------------------------------------------------------------

    /// @notice Autentica `msg.sender` verificando la firma ECDSA su `messageHash`.
    /// @param messageHash bytes32 ottenuto da `getMessageHash(message)`
    /// @param v,r,s       componenti della firma (personal_sign)
    function authenticate(bytes32 messageHash, uint8 v, bytes32 r, bytes32 s) external {
        // personal_sign aggiunge il prefix EIP-191, quindi lo applichiamo prima di ecrecover
        bytes32 ethSigned = toEthSignedMessageHash(messageHash);
        address signer = ecrecover(ethSigned, v, r, s);
        require(signer != address(0), "Invalid signature");
        require(signer == msg.sender, "Signer != msg.sender");

        _isAuth[msg.sender] = true;
        emit Authenticated(msg.sender, messageHash);
    }

    /// @notice Revoca lo stato di autenticazione di chi chiama.
    function revoke() external {
        _isAuth[msg.sender] = false;
        emit Revoked(msg.sender);
    }

    /// -----------------------------------------------------------------------
    /// Helpers
    /// -----------------------------------------------------------------------

    /// @dev Replica di ECDSA.toEthSignedMessageHash(bytes32)
    function toEthSignedMessageHash(bytes32 hash) internal pure returns (bytes32) {
        // "\x19Ethereum Signed Message:\n32" + hash
        return keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", hash));
    }
}
