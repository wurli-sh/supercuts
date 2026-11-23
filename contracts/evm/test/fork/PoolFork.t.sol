// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

import {PoolBase} from "../PoolBase.sol";
import {SupercutsShieldedPool} from "../../src/SupercutsShieldedPool.sol";

interface IUsdcE {
    function balanceOf(address) external view returns (uint256);
    function DOMAIN_SEPARATOR() external view returns (bytes32);
    function transferWithAuthorization(
        address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce,
        uint8 v, bytes32 r, bytes32 s
    ) external;
}

/// @dev HSK mainnet fork test (D-19 step 4). Run: `pnpm contracts:test:fork`.
/// Funds the vault through a REAL USDC.e transferWithAuthorization submitted by a third party,
/// then claims with a deposit proof bound to chain 177, USDC.e and the deterministic pool address.
contract PoolForkTest is PoolBase {
    address constant USDCE = 0x054ed45810DbBAb8B27668922D110669c9D88D0a;
    bytes32 constant TYPEHASH = keccak256(
        "TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
    );

    function test_fork_claimDeposit_realUsdcE_thirdPartySubmits() public {
        vm.createSelectFork(vm.envOr("HSK_MAINNET_RPC", string("https://mainnet.hsk.xyz")));
        assertEq(block.chainid, 177, "must run on HSK mainnet fork");
        _fixtures();
        // deploy at the nonce schedule the fixture was proven against: pool at base+5
        _deployInfra();
        vm.setNonce(address(this), uint64(NONCE_BASE + 5));
        pool = new SupercutsShieldedPool(USDCE, poseidon, address(dv), address(tv), address(wv), 1);
        assertEq(address(pool), vm.parseJsonAddress(fixtureJson, ".fork.pool"), "pool addr");

        uint256[] memory x = vm.parseJsonUintArray(fixtureJson, ".fork.deposit.input");
        uint256 amount = x[4];
        address vault = pool.depositAddress(x[5], amount);

        (address payer, uint256 payerKey) = makeAddrAndKey("payer");
        deal(USDCE, payer, amount + 5000);
        assertGe(IUsdcE(USDCE).balanceOf(payer), amount, "deal() funded payer");

        bytes32 nonce = keccak256("supercuts-fork-test");
        bytes32 digest = keccak256(
            abi.encodePacked(
                "\x19\x01",
                IUsdcE(USDCE).DOMAIN_SEPARATOR(),
                keccak256(abi.encode(TYPEHASH, payer, vault, amount, uint256(0), type(uint256).max, nonce))
            )
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(payerKey, digest);
        vm.prank(address(0x7171)); // a third party (the relayer) submits; payer holds no gas
        IUsdcE(USDCE).transferWithAuthorization(payer, vault, amount, 0, type(uint256).max, nonce, v, r, s);
        assertEq(IUsdcE(USDCE).balanceOf(vault), amount, "vault funded by real USDC.e");

        vm.prank(address(0x7172));
        _claimFork(x);
        assertEq(pool.accountedBalance(), amount);
        assertEq(IUsdcE(USDCE).balanceOf(address(pool)), amount);
        assertEq(IUsdcE(USDCE).balanceOf(vault), 0);
    }

    function _claimFork(uint256[] memory x) internal {
        uint256[] memory a = vm.parseJsonUintArray(fixtureJson, ".fork.deposit.a");
        uint256[] memory b0 = vm.parseJsonUintArray(fixtureJson, ".fork.deposit.b[0]");
        uint256[] memory b1 = vm.parseJsonUintArray(fixtureJson, ".fork.deposit.b[1]");
        uint256[] memory c = vm.parseJsonUintArray(fixtureJson, ".fork.deposit.c");
        pool.claimDeposit([a[0], a[1]], [[b0[0], b0[1]], [b1[0], b1[1]]], [c[0], c[1]], _in6(x));
    }
}
