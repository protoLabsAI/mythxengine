/* global require, process, __dirname */
/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Production server entry point for the Electron-bundled Next.js server.
 *
 * Sets up the environment before requiring the bundled server.js.
 * This file lives at the root of the server-bundle/ (copied by electron-builder).
 */

const path = require('path');

// Ensure process.env is set correctly for the bundled server
process.env.NODE_ENV = process.env.NODE_ENV || 'production';
process.env.HOSTNAME = process.env.HOSTNAME || 'localhost';

// Resolve paths relative to this file's location (inside server-bundle/)
const serverDir = __dirname;
process.chdir(serverDir);

// Ensure the data directory exists for SQLite
const fs = require('fs');
fs.mkdirSync(path.join(serverDir, 'data'), { recursive: true });

// Set DB_PATH if not already set — SQLite database lives alongside the server
// libsql 0.14+ requires file: protocol prefix for local paths
if (!process.env.DB_PATH) {
  process.env.DB_PATH = 'file:' + path.join(serverDir, 'data', 'mythx.db');
}

// Start the bundled Next.js server
require('./server.js');
