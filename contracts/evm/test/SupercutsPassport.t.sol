// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {SupercutsPassport} from "../src/SupercutsPassport.sol";

contract SupercutsPassportTest is Test {
    SupercutsPassport pp;
    address admin = address(0xAD);
    address attester = address(0xA77E57);
    address buyerOwner = address(0xB1); // self-registered wallets: owner == wallet
    address sellerOwner = address(0x51);
    address buyerW = address(0xB1);
    address sellerW = address(0x51);
    bytes32 tk = bytes32(uint256(7));

    function setUp() public {
        pp = new SupercutsPassport(admin, attester);
    }

    function _reg(address owner, string memory handle, address w, string memory ep) internal {
        vm.prank(owner);
        pp.register(handle, w, tk, 11, 12, ep);
    }

    function _both() internal {
        _reg(buyerOwner, "buyer.one", buyerW, "");
        _reg(sellerOwner, "seller-one", sellerW, "https://seller.example/a2a");
    }

    function _policy(uint128 perDeal, uint128 daily, uint8 minTier, uint128 shieldedAbove, bool allowPublic)
        internal
        pure
        returns (SupercutsPassport.Policy memory)
    {
        return SupercutsPassport.Policy(perDeal, daily, minTier, shieldedAbove, allowPublic);
    }

    // ---- register ----------------------------------------------------------------------------
    function test_register() public {
        _both();
        SupercutsPassport.Passport memory p = pp.passportOf(sellerW);
        assertEq(p.owner, sellerOwner);
        assertEq(p.handle, "seller-one");
        assertEq(p.tier, 0);
        assertEq(p.transportKey, tk);
        assertEq(p.noteKeyX, 11);
        assertEq(p.endpoint, "https://seller.example/a2a");
        assertEq(pp.resolve("seller-one"), sellerW);
    }

    function test_registerFor_attesterSetsPolicy() public {
        vm.prank(attester);
        pp.registerFor(sellerOwner, "gasless", sellerW, tk, 1, 2, "", _policy(100, 200, 1, 50, false));
        assertEq(pp.passportOf(sellerW).owner, sellerOwner);
        assertEq(pp.policyOf(sellerW).perDealLimit, 100);
        assertFalse(pp.policyOf(sellerW).allowPublic);
        vm.expectRevert("not attester");
        pp.registerFor(sellerOwner, "other", buyerW, tk, 1, 2, "", _policy(1, 1, 0, 1, true));
    }

    function test_register_squattingAnotherWalletReverts() public {
        vm.prank(address(0xBAD));
        vm.expectRevert("wallet must self-register");
        pp.register("squat.me", buyerW, tk, 1, 2, "https://evil.example");
        // the real wallet can still register afterwards
        _reg(buyerOwner, "real.agent", buyerW, "");
        assertEq(pp.passportOf(buyerW).owner, buyerW);
    }

    function test_registerFor_allowsSeparateOwner() public {
        vm.prank(attester);
        pp.registerFor(address(0xA11CE), "owned.agent", address(0xA6E47), tk, 1, 2, "", _policy(1, 1, 0, 1, true));
        assertEq(pp.passportOf(address(0xA6E47)).owner, address(0xA11CE));
    }

    function test_duplicateHandle() public {
        _reg(buyerOwner, "same.handle", buyerW, "");
        vm.prank(sellerOwner);
        vm.expectRevert("handle taken");
        pp.register("same.handle", sellerW, tk, 1, 2, "");
    }

    function test_walletAlreadyRegistered() public {
        _reg(buyerOwner, "first", buyerW, "");
        vm.prank(buyerOwner);
        vm.expectRevert("wallet registered");
        pp.register("second", buyerW, tk, 1, 2, "");
    }

    function test_invalidHandles() public {
        string[6] memory bad = ["ab", "UPPER", "has space", "under_score", "thishandleiswaytoolongtobevalid-123", "emoji\xf0\x9f\x98\x80"];
        for (uint256 i; i < bad.length; ++i) {
            vm.prank(buyerOwner);
            vm.expectRevert("invalid handle");
            pp.register(bad[i], buyerW, tk, 1, 2, "");
        }
        _reg(buyerOwner, "a.b-9", buyerW, ""); // valid edge chars
    }

    function test_invalidEndpoint() public {
        vm.startPrank(buyerOwner);
        vm.expectRevert("bad endpoint scheme");
        pp.register("ftp.seller", buyerW, tk, 1, 2, "ftp://x");
        vm.expectRevert("bad endpoint scheme");
        pp.register("plain.http", buyerW, tk, 1, 2, "http://example.com");
        bytes memory long = new bytes(201);
        for (uint256 i; i < long.length; ++i) long[i] = "a";
        string memory tooLong = string.concat("https://", string(long));
        vm.expectRevert("endpoint too long");
        pp.register("too.long", buyerW, tk, 1, 2, tooLong);
        vm.stopPrank();
    }

    function test_localhostEndpointOnlyOnAnvilChain() public {
        _reg(buyerOwner, "local.one", buyerW, "http://127.0.0.1:8787");
        _reg(sellerOwner, "local.two", sellerW, "http://localhost:8787");
        vm.chainId(177);
        vm.prank(address(0xC3));
        vm.expectRevert("bad endpoint scheme");
        pp.register("local.three", address(0xC3), tk, 1, 2, "http://127.0.0.1:1");
    }

    function test_zeroKeysRejected() public {
        vm.prank(buyerOwner);
        vm.expectRevert("zero key");
        pp.register("zero.key", buyerW, bytes32(0), 1, 2, "");
    }

    // ---- tier / policy / keys ----------------------------------------------------------------
    function test_tier_attesterOnly() public {
        _both();
        vm.expectRevert("not attester");
        pp.setTier(sellerW, 1);
        vm.prank(sellerOwner);
        vm.expectRevert("not attester");
        pp.setTier(sellerW, 2);
        vm.prank(attester);
        pp.setTier(sellerW, 2);
        assertEq(pp.passportOf(sellerW).tier, 2);
        vm.prank(attester);
        vm.expectRevert("bad tier");
        pp.setTier(sellerW, 3);
        vm.prank(attester);
        vm.expectRevert("unregistered");
        pp.setTier(address(0x999), 1);
    }

    function test_policy_ownerOnly() public {
        _both();
        SupercutsPassport.Policy memory pol = _policy(5, 10, 1, 3, false);
        vm.expectRevert("not owner");
        pp.setPolicy(sellerW, pol);
        vm.prank(buyerOwner);
        vm.expectRevert("not owner");
        pp.setPolicy(sellerW, pol);
        vm.prank(sellerOwner);
        pp.setPolicy(sellerW, pol);
        assertEq(pp.policyOf(sellerW).perDealLimit, 5);
    }

    function test_rotateKeys_and_setEndpoint_ownerOnly() public {
        _both();
        vm.expectRevert("not owner");
        pp.rotateKeys(sellerW, bytes32(uint256(9)), 5, 6);
        vm.prank(sellerOwner);
        pp.rotateKeys(sellerW, bytes32(uint256(9)), 5, 6);
        assertEq(pp.passportOf(sellerW).noteKeyX, 5);
        vm.expectRevert("not owner");
        pp.setEndpoint(sellerW, "https://new.example");
        vm.prank(sellerOwner);
        pp.setEndpoint(sellerW, "https://new.example");
        assertEq(pp.passportOf(sellerW).endpoint, "https://new.example");
    }

    function test_attesterAdmin() public {
        vm.prank(admin);
        pp.setAttester(address(0x1234), true);
        assertTrue(pp.isAttester(address(0x1234)));
        vm.expectRevert("not admin");
        pp.setAttester(address(0x1234), false);
    }

    // ---- checkDeal: every reason code --------------------------------------------------------
    function _check(uint256 amount, uint8 mode) internal view returns (uint8 reason, bool ok) {
        (ok, reason) = pp.checkDeal(buyerW, sellerW, amount, mode);
    }

    function test_checkDeal_ok() public {
        _both();
        (uint8 r, bool ok) = _check(1e6, pp.MODE_SHIELDED());
        assertTrue(ok);
        assertEq(r, pp.OK());
        (r, ok) = _check(1e6, pp.MODE_PUBLIC());
        assertTrue(ok);
    }

    function test_checkDeal_invalidMode() public {
        _both();
        (uint8 r, bool ok) = _check(1, 2);
        assertFalse(ok);
        assertEq(r, pp.INVALID_MODE());
    }

    function test_checkDeal_unregistered() public {
        _reg(sellerOwner, "seller-one", sellerW, "");
        (uint8 r,) = _check(1, 0);
        assertEq(r, pp.BUYER_NOT_REGISTERED());
        SupercutsPassport fresh = new SupercutsPassport(admin, attester);
        vm.prank(buyerOwner);
        fresh.register("buyer.one", buyerW, tk, 1, 2, "");
        (, r) = fresh.checkDeal(buyerW, sellerW, 1, 0);
        assertEq(r, fresh.SELLER_NOT_REGISTERED());
    }

    function test_checkDeal_buyerLimits() public {
        _both();
        vm.prank(buyerOwner);
        pp.setPolicy(buyerW, _policy(10, type(uint128).max, 0, type(uint128).max, true));
        (uint8 r,) = _check(11, 0);
        assertEq(r, pp.BUYER_PER_DEAL_LIMIT());
        vm.prank(buyerOwner);
        pp.setPolicy(buyerW, _policy(type(uint128).max, 10, 0, type(uint128).max, true));
        (r,) = _check(11, 0);
        assertEq(r, pp.BUYER_DAILY_LIMIT());
    }

    function test_checkDeal_tiers() public {
        _both();
        vm.prank(buyerOwner);
        pp.setPolicy(buyerW, _policy(type(uint128).max, type(uint128).max, 1, type(uint128).max, true));
        (uint8 r,) = _check(1, 0);
        assertEq(r, pp.SELLER_TIER_TOO_LOW());
        vm.prank(attester);
        pp.setTier(sellerW, 1);
        (, bool ok) = _check(1, 0);
        assertTrue(ok);
        vm.prank(sellerOwner);
        pp.setPolicy(sellerW, _policy(type(uint128).max, type(uint128).max, 2, type(uint128).max, true));
        (r,) = _check(1, 0);
        assertEq(r, pp.BUYER_TIER_TOO_LOW());
    }

    function test_checkDeal_sellerLimit() public {
        _both();
        vm.prank(sellerOwner);
        pp.setPolicy(sellerW, _policy(5, type(uint128).max, 0, type(uint128).max, true));
        (uint8 r,) = _check(6, 0);
        assertEq(r, pp.SELLER_LIMIT());
    }

    function test_checkDeal_publicNotAllowed_and_shieldedRequired() public {
        _both();
        vm.prank(sellerOwner);
        pp.setPolicy(sellerW, _policy(type(uint128).max, type(uint128).max, 0, type(uint128).max, false));
        (uint8 r,) = _check(1, 1);
        assertEq(r, pp.PUBLIC_NOT_ALLOWED());
        (, bool ok) = _check(1, 0);
        assertTrue(ok, "shielded still fine");
        vm.prank(sellerOwner);
        pp.setPolicy(sellerW, _policy(type(uint128).max, type(uint128).max, 0, 100, true));
        (r,) = _check(101, 1);
        assertEq(r, pp.SHIELDED_REQUIRED());
        (, ok) = _check(100, 1);
        assertTrue(ok);
    }

    // ---- recordPublicSettlement ---------------------------------------------------------------
    function test_recordPublicSettlement_attesterOnly_and_idempotent() public {
        bytes32 ref = keccak256("payment-1");
        vm.expectRevert("not attester");
        pp.recordPublicSettlement(ref, buyerW, sellerW, 5, 99);
        vm.recordLogs();
        vm.startPrank(attester);
        pp.recordPublicSettlement(ref, buyerW, sellerW, 5, 99);
        pp.recordPublicSettlement(ref, buyerW, sellerW, 5, 99); // idempotent: no second event, no revert
        vm.stopPrank();
        assertEq(vm.getRecordedLogs().length, 1, "exactly one PublicSettlement event");
        assertTrue(pp.settlementRecorded(ref));
    }
}
