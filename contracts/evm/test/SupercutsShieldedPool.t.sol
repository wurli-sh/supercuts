// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

import {PoolBase} from "./PoolBase.sol";
import {SupercutsShieldedPool} from "../src/SupercutsShieldedPool.sol";
import {DepositVault} from "../src/DepositVault.sol";
import {MockUSDC3009} from "../src/test-only/MockUSDC3009.sol";
import {MockHostileToken} from "./Mocks.sol";

interface IToken {
    function mint(address to, uint256 v) external;
    function approve(address s, uint256 v) external returns (bool);
    function transfer(address to, uint256 v) external returns (bool);
    function balanceOf(address a) external view returns (uint256);
}

contract SupercutsShieldedPoolTest is PoolBase {
    uint256 constant DEP = 50_000_000; // 50 USDC
    uint256 constant DEP2 = 10_000_000;
    uint256 constant DEAL = 37_000_000;
    uint256 constant W1 = 30_000_000;
    uint256 constant CHANGE = 13_000_000;
    address constant RECIPIENT = 0x00000000000000000000000000000000000CAFe0;
    address payer = address(0xBEEF);

    MockUSDC3009 token;

    function setUp() public virtual {
        _fixtures();
        _deployInfra();
        token = MockUSDC3009(_newToken()); // nonce base + 4
        _deployPool(address(token));
        assertEq(address(token), vm.parseJsonAddress(fixtureJson, ".token"), "token addr");
        assertEq(address(pool), vm.parseJsonAddress(fixtureJson, ".pool"), "pool addr");
    }

    function _newToken() internal virtual returns (address) {
        return address(new MockUSDC3009());
    }

    function _deployPool(address asset) internal {
        pool = new SupercutsShieldedPool(asset, poseidon, address(dv), address(tv), address(wv), 1);
    }

    // ---- helpers -----------------------------------------------------------------------------
    function _deposit(string memory key, uint256 amount) internal {
        (Proof memory p, uint256[] memory x) = _proof(key);
        token.mint(address(this), amount);
        token.approve(address(pool), amount);
        pool.deposit(p.a, p.b, p.c, _in6(x));
    }

    function _claim(string memory key) internal {
        (Proof memory p, uint256[] memory x) = _proof(key);
        pool.claimDeposit(p.a, p.b, p.c, _in6(x));
    }

    function _fundVault(string memory key, uint256 amount, uint256 fundAmount) internal returns (address vault) {
        (, uint256[] memory x) = _proof(key);
        vault = pool.depositAddress(x[5], amount);
        token.mint(vault, fundAmount);
    }

    function _transfer() internal {
        (Proof memory p, uint256[] memory x) = _proof("transfer");
        pool.transferPrivate(p.a, p.b, p.c, _in11(x));
    }

    function _withdraw(string memory key) internal {
        (Proof memory p, uint256[] memory x) = _proof(key);
        pool.withdraw(p.a, p.b, p.c, _in9(x));
    }

    function _commitment(string memory key) internal view returns (uint256) {
        (, uint256[] memory x) = _proof(key);
        return x[5];
    }

    // ---- deposit -----------------------------------------------------------------------------
    function test_deposit_happyPath() public {
        _deposit("deposit1", DEP);
        assertEq(pool.accountedBalance(), DEP);
        assertEq(token.balanceOf(address(pool)), DEP);
        assertTrue(pool.insertedCommitments(_commitment("deposit1")));
        assertEq(pool.nextLeafIndex(), 1);
    }

    function test_deposit_duplicateCommitment() public {
        _deposit("deposit1", DEP);
        (Proof memory p, uint256[] memory x) = _proof("deposit1");
        token.mint(address(this), DEP);
        token.approve(address(pool), DEP);
        vm.expectRevert("duplicate note");
        pool.deposit(p.a, p.b, p.c, _in6(x));
    }

    function test_deposit_wrongDomain() public {
        (Proof memory p, uint256[] memory x) = _proof("deposit1");
        x[0] = 1; // chain id
        vm.expectRevert("wrong deployment");
        pool.deposit(p.a, p.b, p.c, _in6(x));
        (p, x) = _proof("deposit1");
        x[2] = 2; // verifier version
        vm.expectRevert("wrong version or asset");
        pool.deposit(p.a, p.b, p.c, _in6(x));
    }

    function test_deposit_mutatedPublicInput() public {
        (Proof memory p, uint256[] memory x) = _proof("deposit1");
        x[4] = DEP - 1;
        token.mint(address(this), DEP);
        token.approve(address(pool), DEP);
        vm.expectRevert("invalid deposit proof");
        pool.deposit(p.a, p.b, p.c, _in6(x));
    }

    // ---- claimDeposit ------------------------------------------------------------------------
    function test_claim_happyPath() public {
        address vault = _fundVault("deposit1", DEP, DEP);
        _claim("deposit1");
        assertEq(token.balanceOf(vault), 0);
        assertEq(token.balanceOf(address(pool)), DEP);
        assertEq(pool.accountedBalance(), DEP);
        assertTrue(pool.insertedCommitments(_commitment("deposit1")));
    }

    function test_claim_beforeFunding_reverts() public {
        vm.expectRevert("vault underfunded");
        this.claimExternal("deposit1");
    }

    function test_claim_withSurplus_keepsUnaccountedDust() public {
        uint256 surplus = 3001; // like HSP's 0.003001 USDC gas fee
        address vault = _fundVault("deposit1", DEP, DEP + surplus);
        _claim("deposit1");
        assertEq(token.balanceOf(vault), 0, "vault emptied");
        assertEq(pool.accountedBalance(), DEP, "credits exactly amount");
        assertEq(token.balanceOf(address(pool)), DEP + surplus, "surplus stays in pool");
        assertGe(token.balanceOf(address(pool)), pool.accountedBalance());
    }

    function test_claim_differentAmountThanVault_reverts() public {
        // vault funded for (deposit1 commitment, 50) only; claiming deposit2 (10) finds its own vault empty
        _fundVault("deposit1", DEP, DEP);
        vm.expectRevert("vault underfunded");
        this.claimExternal("deposit2");
    }

    function test_claim_secondClaimSameCommitment_reverts() public {
        _fundVault("deposit1", DEP, DEP * 2);
        _claim("deposit1");
        vm.expectRevert("duplicate note");
        this.claimExternal("deposit1");
    }

    function test_claim_byArbitraryAddress_succeeds() public {
        _fundVault("deposit1", DEP, DEP);
        vm.prank(address(0xA11CE));
        this.claimExternal("deposit1");
        assertEq(pool.accountedBalance(), DEP);
    }

    function test_vault_release_onlyPool() public {
        (, uint256[] memory x) = _proof("deposit1");
        _fundVault("deposit1", DEP, DEP);
        _claim("deposit1");
        address vault = pool.depositAddress(x[5], DEP);
        vm.expectRevert("only pool");
        DepositVault(vault).release();
        address impl = pool.vaultImplementation();
        vm.expectRevert("only pool");
        DepositVault(impl).release();
    }

    function test_depositAddress_equalsDeployedClone() public {
        (, uint256[] memory x) = _proof("deposit1");
        address predicted = pool.depositAddress(x[5], DEP);
        assertEq(predicted.code.length, 0);
        token.mint(predicted, DEP);
        _claim("deposit1");
        assertGt(predicted.code.length, 0, "clone deployed at predicted address");
        // different amount -> different vault
        assertTrue(pool.depositAddress(x[5], DEP) != pool.depositAddress(x[5], DEP + 1));
    }

    // external wrapper so vm.expectRevert targets a call frame
    function claimExternal(string memory key) external {
        _claim(key);
    }

    // ---- transferPrivate ---------------------------------------------------------------------
    function test_transfer_happyPath() public {
        _deposit("deposit1", DEP);
        _transfer();
        assertEq(pool.nextLeafIndex(), 3);
        (, uint256[] memory x) = _proof("transfer");
        assertTrue(pool.consumedDeals(x[5]));
        assertTrue(pool.consumedNotes(x[7]));
        assertTrue(pool.insertedCommitments(x[8]) && pool.insertedCommitments(x[9]));
        assertEq(pool.accountedBalance(), DEP, "transfer moves no tokens");
    }

    function test_transfer_dealReplay() public {
        _deposit("deposit1", DEP);
        _transfer();
        (Proof memory p, uint256[] memory x) = _proof("transfer");
        vm.expectRevert("already consumed");
        pool.transferPrivate(p.a, p.b, p.c, _in11(x));
    }

    function test_transfer_noteDoubleSpend() public {
        _deposit("deposit1", DEP);
        _transfer();
        (Proof memory p, uint256[] memory x) = _proof("transfer");
        x[5] = x[5] + 1; // new deal id, same input nullifier
        vm.expectRevert("already consumed");
        pool.transferPrivate(p.a, p.b, p.c, _in11(x));
    }

    function test_transfer_expiredDeal() public {
        _deposit("deposit1", DEP);
        (Proof memory p, uint256[] memory x) = _proof("transfer");
        vm.warp(x[10] + 1);
        vm.expectRevert("expired");
        pool.transferPrivate(p.a, p.b, p.c, _in11(x));
    }

    function test_transfer_unknownRoot() public {
        // note never deposited: the proof's root (tree with one leaf) is unknown to a fresh pool
        (Proof memory p, uint256[] memory x) = _proof("transfer");
        vm.expectRevert("unknown root");
        pool.transferPrivate(p.a, p.b, p.c, _in11(x));
    }

    function test_transfer_mutatedPublicInput() public {
        _deposit("deposit1", DEP);
        (Proof memory p, uint256[] memory x) = _proof("transfer");
        x[8] = x[8] + 1; // payment commitment
        vm.expectRevert("invalid transfer proof");
        pool.transferPrivate(p.a, p.b, p.c, _in11(x));
    }

    // ---- withdraw (partial) ------------------------------------------------------------------
    function _toWithdrawState() internal {
        _deposit("deposit1", DEP);
        _transfer();
    }

    function test_withdraw_partial_30of37() public {
        _toWithdrawState();
        uint256 leavesBefore = pool.nextLeafIndex();
        _withdraw("withdraw");
        (, uint256[] memory x) = _proof("withdraw");
        assertEq(token.balanceOf(RECIPIENT), W1);
        assertEq(pool.accountedBalance(), DEP - W1);
        assertEq(pool.nextLeafIndex(), leavesBefore + 1, "change leaf inserted");
        assertTrue(pool.insertedCommitments(x[8]), "change commitment inserted");
        assertTrue(pool.consumedNotes(x[5]));
    }

    function test_withdraw_changeAmountZero() public {
        _toWithdrawState();
        _withdraw("withdrawFull");
        assertEq(token.balanceOf(RECIPIENT), CHANGE);
        (, uint256[] memory x) = _proof("withdrawFull");
        assertTrue(pool.insertedCommitments(x[8]), "zero-amount change note still inserted");
    }

    function test_withdraw_doubleSpend() public {
        _toWithdrawState();
        _withdraw("withdraw");
        (Proof memory p, uint256[] memory x) = _proof("withdraw");
        vm.expectRevert("note consumed");
        pool.withdraw(p.a, p.b, p.c, _in9(x));
    }

    function test_withdraw_zeroChangeCommitment() public {
        _toWithdrawState();
        (Proof memory p, uint256[] memory x) = _proof("withdraw");
        x[8] = 0;
        vm.expectRevert("invalid change");
        pool.withdraw(p.a, p.b, p.c, _in9(x));
    }

    function test_withdraw_duplicateChangeCommitment() public {
        _toWithdrawState();
        (Proof memory p, uint256[] memory x) = _proof("withdraw");
        x[8] = _commitment("deposit1"); // already inserted
        vm.expectRevert("duplicate note");
        pool.withdraw(p.a, p.b, p.c, _in9(x));
    }

    function test_withdraw_mutatedAmount() public {
        _toWithdrawState();
        (Proof memory p, uint256[] memory x) = _proof("withdraw");
        x[7] = x[7] + 1;
        vm.expectRevert("invalid withdraw proof");
        pool.withdraw(p.a, p.b, p.c, _in9(x));
    }

    function test_withdraw_unknownRoot() public {
        _deposit("deposit1", DEP);
        (Proof memory p, uint256[] memory x) = _proof("withdraw");
        vm.expectRevert("unknown root");
        pool.withdraw(p.a, p.b, p.c, _in9(x));
    }

    // ---- invariant (fuzz) --------------------------------------------------------------------
    /// @dev Any surplus sent to the vault and any stray token donation to the pool keeps
    /// balanceOf(pool) >= accountedBalance; withdraw reduces both by the same amount.
    function testFuzz_accountedBalanceInvariant(uint96 surplus, uint96 donation) public {
        _fundVault("deposit1", DEP, DEP + uint256(surplus));
        _claim("deposit1");
        token.mint(address(pool), donation);
        assertGe(token.balanceOf(address(pool)), pool.accountedBalance());
        _transfer();
        _withdraw("withdraw");
        assertGe(token.balanceOf(address(pool)), pool.accountedBalance());
        assertEq(pool.accountedBalance(), DEP - W1);
        _withdraw("withdrawFull");
        assertGe(token.balanceOf(address(pool)), pool.accountedBalance());
        assertEq(pool.accountedBalance(), DEP - W1 - CHANGE);
    }
}

/// @dev Same deterministic deployment, but the asset is a hostile token (fee-on-transfer / re-entrant).
contract PoolHostileTokenTest is SupercutsShieldedPoolTest {
    function _newToken() internal override returns (address) {
        return address(new MockHostileToken());
    }

    function test_claim_feeOnTransferToken_reverts() public {
        // Rebuild with a fee-skimming asset at the same token address (nonce slot 4).
                MockHostileToken t = MockHostileToken(address(token));
        (, uint256[] memory x) = _proof("deposit1");
        address vault = pool.depositAddress(x[5], DEP);
        t.mint(vault, DEP);
        t.setFeeBps(100); // 1% skimmed when the vault releases
        (Proof memory p,) = _proof("deposit1");
        vm.expectRevert("inexact claim");
        pool.claimDeposit(p.a, p.b, p.c, _in6(x));
        p;
    }

    function test_claim_reentrancy_reverts() public {
                MockHostileToken t = MockHostileToken(address(token));
        (Proof memory p, uint256[] memory x) = _proof("deposit1");
        t.mint(pool.depositAddress(x[5], DEP), DEP);
        // while the vault releases, the token calls back into claimDeposit
        t.arm(address(pool), abi.encodeCall(pool.claimDeposit, (p.a, p.b, p.c, _in6(x))));
        vm.expectRevert("reentry reverted");
        pool.claimDeposit(p.a, p.b, p.c, _in6(x));
    }

    function test_deposit_inexactTokenReverts() public {
                MockHostileToken t = MockHostileToken(address(token));
        t.mint(address(this), DEP);
        t.approve(address(pool), DEP);
        t.setFeeBps(100);
        (Proof memory p, uint256[] memory x) = _proof("deposit1");
        vm.expectRevert("inexact deposit");
        pool.deposit(p.a, p.b, p.c, _in6(x));
    }

    function test_withdraw_inexactTokenReverts() public {
                MockHostileToken t = MockHostileToken(address(token));
        _deposit_h(t, "deposit1", DEP);
        (Proof memory tp, uint256[] memory tx_) = _proof("transfer");
        pool.transferPrivate(tp.a, tp.b, tp.c, _in11(tx_));
        t.setFeeBps(100);
        (Proof memory p, uint256[] memory x) = _proof("withdraw");
        vm.expectRevert("inexact withdrawal");
        pool.withdraw(p.a, p.b, p.c, _in9(x));
    }

    function test_withdraw_reentrancy_reverts() public {
                MockHostileToken t = MockHostileToken(address(token));
        _deposit_h(t, "deposit1", DEP);
        (Proof memory tp, uint256[] memory tx_) = _proof("transfer");
        pool.transferPrivate(tp.a, tp.b, tp.c, _in11(tx_));
        (Proof memory p, uint256[] memory x) = _proof("withdraw");
        t.arm(address(pool), abi.encodeCall(pool.withdraw, (p.a, p.b, p.c, _in9(x))));
        vm.expectRevert("reentry reverted");
        pool.withdraw(p.a, p.b, p.c, _in9(x));
    }

    function _deposit_h(MockHostileToken t, string memory key, uint256 amount) internal {
        (Proof memory p, uint256[] memory x) = _proof(key);
        t.mint(address(this), amount);
        t.approve(address(pool), amount);
        pool.deposit(p.a, p.b, p.c, _in6(x));
    }

}
