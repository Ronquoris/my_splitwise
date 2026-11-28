const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Limit workers to 1 to avoid Node 24 Windows V8 Zone allocator concurrency bug
config.maxWorkers = 1;

module.exports = config;
