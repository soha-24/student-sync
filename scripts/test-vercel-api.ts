// Local harness that exercises the bundled Vercel API function the same way
// the Vercel runtime does: an incoming Node request dispatched to the handler.
import http from 'node:http';
import handler from '../api/[...path].js';

process.env.NODE_ENV = 'production';
process.env.AUTH_SECRET = 'local-test-secret-that-is-long-enough!!';

const server = http.createServer((req, res) => {
  void handler(req, res);
});

server.listen(8787, '127.0.0.1', () => {
  console.log('test harness listening on 8787');
});
