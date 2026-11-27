// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {IPoseidonTwo} from "../src/SupercutsShieldedPool.sol";

interface ILegacyPoseidon {
    function poseidon(uint256[2] calldata inputs) external pure returns (uint256);
}

contract PoseidonTest is Test {
    uint256 constant FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    IPoseidonTwo optimized;
    ILegacyPoseidon legacy;

    function setUp() public {
        optimized = IPoseidonTwo(_deploy(vm.parseBytes(vm.readFile("fixtures/poseidon-t3.creation.hex"))));
        legacy = ILegacyPoseidon(_deploy(vm.parseBytes(vm.readFile("../../circuits/fixtures/poseidon2.creation.hex"))));
    }

    function test_poseidonMatchesJsVectors() public view {
        string memory json = vm.readFile("../../sdk/core/test/fixtures/poseidon.json");
        for (uint256 i; i < 5; ++i) {
            string memory k = string.concat(".vectors[", vm.toString(i), "]");
            uint256[] memory inp = vm.parseJsonUintArray(json, string.concat(k, ".inputs"));
            uint256 want = vm.parseJsonUint(json, string.concat(k, ".output"));
            assertEq(optimized.hash([inp[0], inp[1]]), want, "vector mismatch");
        }
    }

    /// forge-config: default.fuzz.runs = 10000
    function testFuzz_matchesLegacy(uint256 left, uint256 right) public view {
        _assertMatch([left, right]);
        _assertMatch([left % FIELD, right % FIELD]);
    }

    function test_matchesLegacyAtFieldBoundaries() public view {
        uint256[6] memory values = [uint256(0), 1, FIELD - 1, FIELD, FIELD + 1, type(uint256).max];
        for (uint256 i; i < values.length; ++i) {
            for (uint256 j; j < values.length; ++j) {
                _assertMatch([values[i], values[j]]);
            }
        }
    }

    function _assertMatch(uint256[2] memory inputs) private view {
        assertEq(optimized.hash(inputs), legacy.poseidon(inputs), "legacy hash mismatch");
    }

    function _deploy(bytes memory code) private returns (address deployed) {
        assembly {
            deployed := create(0, add(code, 0x20), mload(code))
        }
        require(deployed != address(0), "poseidon deploy failed");
    }
}
