// Forces DNS lookups to IPv4 for Node processes on machines with a broken
// IPv6 route (no default v6 route -> Node's happy-eyeballs stalls and
// connections to dual-stack hosts like api.expo.dev time out).
// Used via NODE_OPTIONS=--require=./scripts/force-ipv4.cjs (see "eas" script).
const dns = require('dns');

const originalLookup = dns.lookup;
dns.lookup = function (hostname, options, callback) {
  if (typeof options === 'function') {
    callback = options;
    options = {};
  }
  options = Object.assign({}, options || {}, { family: 4 });
  return originalLookup.call(dns, hostname, options, callback);
};
