// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

import {IERC20PoolAsset} from "./SupercutsShieldedPool.sol";

/// @notice Per-deposit vault. The pool clones it (EIP-1167) at a deterministic address derived
/// from (commitment, amount). The funding transfer lands here; the pool sweeps it in claimDeposit.
/// @dev Immutables live in the implementation's bytecode, which clones delegatecall into, so the
/// clones read the same `pool` and `asset`.
contract DepositVault {
    address public immutable pool;
    IERC20PoolAsset public immutable asset;

    constructor(address pool_, address asset_) {
        pool = pool_;
        asset = IERC20PoolAsset(asset_);
    }

    /// @notice Moves the vault's whole asset balance to the pool (HSP may add its gas fee on top).
    function release() external {
        require(msg.sender == pool, "only pool");
        uint256 bal = asset.balanceOf(address(this));
        if (bal != 0) require(asset.transfer(pool, bal), "release failed");
    }
}
