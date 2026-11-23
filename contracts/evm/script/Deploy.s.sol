// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

import {Script} from "forge-std/Script.sol";
import {SupercutsShieldedPool} from "../src/SupercutsShieldedPool.sol";
import {SupercutsPassport} from "../src/SupercutsPassport.sol";
import {DepositVerifier} from "../src/verifiers/DepositVerifier.sol";
import {TransferVerifier} from "../src/verifiers/TransferVerifier.sol";
import {WithdrawVerifier} from "../src/verifiers/WithdrawVerifier.sol";
import {MockUSDC3009} from "../src/test-only/MockUSDC3009.sol";

/// @notice Deploys Poseidon(2), the 3 verifiers, (a mock token off mainnet), the pool and the passport.
/// Env: ASSET (address, or unset/0x0 -> deploy the mock), RELAYER (passport attester), POSEIDON_HEX_PATH.
/// The mock token is refused everywhere except local (31337/1337) and hsk-testnet (133). The pool has no admin and no attester (D-30).
contract Deploy is Script {
    uint256 internal constant HSK_TESTNET = 133;
    uint256 internal constant VERIFIER_VERSION = 1;

    function run() external {
        address asset = vm.envOr("ASSET", address(0));
        address relayer = vm.envAddress("RELAYER");
        bytes memory poseidonCode = vm.parseBytes(vm.readFile(vm.envString("POSEIDON_HEX_PATH")));

        // DEPLOYER_PK is read from the environment (never argv); unset -> forge's own signer (anvil --unlocked).
        uint256 pk = vm.envOr("DEPLOYER_PK", uint256(0));
        address deployer;
        if (pk != 0) {
            deployer = vm.addr(pk);
            vm.startBroadcast(pk);
        } else {
            deployer = msg.sender;
            vm.startBroadcast();
        }
        address poseidon;
        assembly {
            poseidon := create(0, add(poseidonCode, 0x20), mload(poseidonCode))
        }
        require(poseidon != address(0), "poseidon deploy failed");
        DepositVerifier dv = new DepositVerifier();
        TransferVerifier tv = new TransferVerifier();
        WithdrawVerifier wv = new WithdrawVerifier();
        if (asset == address(0)) {
            require(
                block.chainid == 31337 || block.chainid == 1337 || block.chainid == HSK_TESTNET,
                "mock token only on local and hsk-testnet"
            );
            asset = address(new MockUSDC3009());
        }
        SupercutsShieldedPool pool =
            new SupercutsShieldedPool(asset, poseidon, address(dv), address(tv), address(wv), VERIFIER_VERSION);
        SupercutsPassport passport = new SupercutsPassport(deployer, relayer);
        vm.stopBroadcast();

        string memory k = "deployment";
        vm.serializeAddress(k, "poseidon", poseidon);
        vm.serializeAddress(k, "depositVerifier", address(dv));
        vm.serializeAddress(k, "transferVerifier", address(tv));
        vm.serializeAddress(k, "withdrawVerifier", address(wv));
        vm.serializeAddress(k, "asset", asset);
        vm.serializeAddress(k, "pool", address(pool));
        vm.serializeAddress(k, "vaultImplementation", pool.vaultImplementation());
        vm.serializeAddress(k, "deployer", deployer);
        string memory out = vm.serializeAddress(k, "passport", address(passport));
        vm.writeJson(out, vm.envString("DEPLOY_OUT"));
    }
}
