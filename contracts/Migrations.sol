// SPDX-License-Identifier: MIT
pragma solidity ^0.8.21;

/// @title Migrations
/// @notice Standard Truffle bookkeeping contract that tracks which
///         migration scripts have already been run against a network.
contract Migrations {
    address public owner;
    uint256 public last_completed_migration;

    modifier restricted() {
        require(msg.sender == owner, "Migrations: caller is not the owner");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    function setCompleted(uint256 completed) public restricted {
        last_completed_migration = completed;
    }
}
