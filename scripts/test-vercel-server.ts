// Local harness: run the bundled server.js exactly as Vercel would (as a
// request handler), with production-style environment.
process.env.NODE_ENV = 'production';
process.env.AUTH_SECRET = 'local-test-secret-that-is-long-enough!!';
process.env.SCHOOL_SYNC_DATA_FILE = './test-data.json';

import http from 'node:http';
import app from '../server.js';

const server = http.createServer(app);
server.listen(8788, '127.0.0.1', () => {
  console.log('vercel-style test server on http://127.0.0.1:8788');
});
