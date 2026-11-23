// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {SupercutsShieldedPool} from "../src/SupercutsShieldedPool.sol";
import {DepositVerifier} from "../src/verifiers/DepositVerifier.sol";
import {TransferVerifier} from "../src/verifiers/TransferVerifier.sol";
import {WithdrawVerifier} from "../src/verifiers/WithdrawVerifier.sol";

/// @dev Deterministic deployment: the test contract deploys at nonces 1000.. in a fixed order, so
/// the pool and token addresses match those baked into circuits/fixtures/pool.json.
abstract contract PoolBase is Test {
    uint256 internal constant NONCE_BASE = 1000;
    string internal fixtureJson;

    struct Proof {
        uint256[2] a;
        uint256[2][2] b;
        uint256[2] c;
    }

    SupercutsShieldedPool internal pool;
    address internal poseidon;
    DepositVerifier internal dv;
    TransferVerifier internal tv;
    WithdrawVerifier internal wv;

    function _fixtures() internal {
        fixtureJson = vm.readFile("../../circuits/fixtures/pool.json");
    }

    function _deployInfra() internal {
        vm.setNonce(address(this), uint64(NONCE_BASE));
        bytes memory code = vm.parseBytes(vm.readFile("../../circuits/fixtures/poseidon2.creation.hex"));
        address p;
        assembly {
            p := create(0, add(code, 0x20), mload(code))
        }
        require(p != address(0), "poseidon deploy");
        poseidon = p;
        dv = new DepositVerifier();
        tv = new TransferVerifier();
        wv = new WithdrawVerifier();
    }

    function _proof(string memory key) internal view returns (Proof memory pr, uint256[] memory input) {
        string memory base = string.concat(".proofs.", key);
        uint256[] memory a = vm.parseJsonUintArray(fixtureJson, string.concat(base, ".a"));
        uint256[] memory b0 = vm.parseJsonUintArray(fixtureJson, string.concat(base, ".b[0]"));
        uint256[] memory b1 = vm.parseJsonUintArray(fixtureJson, string.concat(base, ".b[1]"));
        uint256[] memory c = vm.parseJsonUintArray(fixtureJson, string.concat(base, ".c"));
        input = vm.parseJsonUintArray(fixtureJson, string.concat(base, ".input"));
        pr.a = [a[0], a[1]];
        pr.b = [[b0[0], b0[1]], [b1[0], b1[1]]];
        pr.c = [c[0], c[1]];
    }

    function _in6(uint256[] memory x) internal pure returns (uint256[6] memory o) {
        for (uint256 i; i < 6; ++i) o[i] = x[i];
    }

    function _in9(uint256[] memory x) internal pure returns (uint256[9] memory o) {
        for (uint256 i; i < 9; ++i) o[i] = x[i];
    }

    function _in11(uint256[] memory x) internal pure returns (uint256[11] memory o) {
        for (uint256 i; i < 11; ++i) o[i] = x[i];
    }
}
