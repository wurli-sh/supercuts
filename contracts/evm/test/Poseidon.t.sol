// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

import {PoolBase} from "./PoolBase.sol";
import {IPoseidonTwo} from "../src/SupercutsShieldedPool.sol";

/// @dev The Poseidon(2) contract (circomlibjs bytecode) must equal the circomlibjs JS Poseidon
/// on the known-answer vectors in sdk/core/test/fixtures/poseidon.json.
contract PoseidonTest is PoolBase {
    function test_poseidonMatchesJsVectors() public {
        _deployInfra();
        string memory json = vm.readFile("../../sdk/core/test/fixtures/poseidon.json");
        for (uint256 i; i < 5; ++i) {
            string memory k = string.concat(".vectors[", vm.toString(i), "]");
            uint256[] memory inp = vm.parseJsonUintArray(json, string.concat(k, ".inputs"));
            uint256 want = vm.parseJsonUint(json, string.concat(k, ".output"));
            assertEq(IPoseidonTwo(poseidon).poseidon([inp[0], inp[1]]), want, "vector mismatch");
        }
    }
}
