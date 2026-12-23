// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// Encodes a 32-byte Stellar key as its text address (SEP-23 strkey), which Circle's forwarder expects.
library StellarAddress {
    bytes32 private constant ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    uint8 internal constant ACCOUNT = 6 << 3; // "G..."
    uint8 internal constant CONTRACT = 2 << 3; // "C..."

    function encode(uint8 version, bytes32 key) internal pure returns (bytes memory out) {
        uint16 crc = _crc16(abi.encodePacked(version, key));
        // 1 version byte + 32 key bytes + 2 checksum bytes (little endian) = 280 bits = 56 base32 characters.
        uint256 high = (uint256(version) << 248) | (uint256(key) >> 8); // first 32 bytes
        uint256 low = (uint256(uint8(uint256(key))) << 16) | (uint256(uint8(crc)) << 8) | uint256(crc >> 8); // last 3
        out = new bytes(56);
        for (uint256 i = 56; i > 0; i--) {
            out[i - 1] = ALPHABET[low & 31];
            low = (low >> 5) | ((high & 31) << 19);
            high >>= 5;
        }
    }

    /// CRC16-XMODEM.
    function _crc16(bytes memory data) private pure returns (uint16 crc) {
        for (uint256 i = 0; i < data.length; i++) {
            crc ^= uint16(uint8(data[i])) << 8;
            for (uint256 b = 0; b < 8; b++) {
                crc = crc & 0x8000 != 0 ? (crc << 1) ^ 0x1021 : crc << 1;
            }
        }
    }
}
