// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

/// @dev Minimal ERC-20 that skims `feeBps` of every transfer (fee-on-transfer), optionally
/// re-entering `target` with `data` once from `transfer` when armed.
contract MockHostileToken {
    uint8 public constant decimals = 6;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    uint256 public feeBps;
    address public target;
    bytes public data;
    bool private busy;

    function setFeeBps(uint256 bps) external { feeBps = bps; }
    function arm(address t, bytes calldata d) external { target = t; data = d; }
    function mint(address to, uint256 v) external { balanceOf[to] += v; }
    function approve(address s, uint256 v) external returns (bool) { allowance[msg.sender][s] = v; return true; }

    function transfer(address to, uint256 v) external returns (bool) {
        _move(msg.sender, to, v);
        if (target != address(0) && !busy) {
            busy = true;
            (bool ok,) = target.call(data);
            require(ok, "reentry reverted");
            busy = false;
        }
        return true;
    }

    function transferFrom(address from, address to, uint256 v) external returns (bool) {
        allowance[from][msg.sender] -= v;
        _move(from, to, v);
        return true;
    }

    function _move(address from, address to, uint256 v) private {
        uint256 fee = v * feeBps / 10_000;
        balanceOf[from] -= v;
        balanceOf[to] += v - fee;
    }
}
