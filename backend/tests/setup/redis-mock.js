// Jest moduleNameMapper swaps `ioredis` for this file so unit tests use
// an in-memory redis. Both default and named exports mirror ioredis.
const IORedisMock = require('ioredis-mock');
module.exports = IORedisMock;
module.exports.default = IORedisMock;
module.exports.Redis = IORedisMock;
