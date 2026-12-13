// tests/hosted-check.test.ts loads this file into a child process with `node --import`.
// It replaces the functions that open a connection, send a datagram or look up a host name. Each call
// writes one line to the file that NETWORK_LOG names, and then fails. So the child reaches no network,
// and the test reads every attempt. fetch, node:http, node:https and node:tls all open their connections
// with net.Socket.prototype.connect.
import { appendFileSync } from "node:fs";
import dgram from "node:dgram";
import dns from "node:dns";
import net from "node:net";

function refuse(what) {
  appendFileSync(process.env.NETWORK_LOG, `${what}\n`);
  throw new Error(`The test allows no network: ${what}`);
}

net.Socket.prototype.connect = function connect(...args) {
  // node:net and node:http pass one array that holds the options. Other callers pass the options, or a
  // port and a host.
  const [first, second] = Array.isArray(args[0]) ? args[0] : args;
  const to = first !== null && typeof first === "object" ? first : { port: first, host: typeof second === "string" ? second : undefined };
  refuse(`connect ${String(to.host ?? to.path ?? "localhost")}:${String(to.port ?? "")}`);
};
for (const name of ["connect", "send", "bind"]) {
  dgram.Socket.prototype[name] = () => refuse(`datagram ${name}`);
}
for (const name of ["lookup", "resolve", "resolve4", "resolve6", "resolveAny"]) {
  dns[name] = (host) => refuse(`${name} ${String(host)}`);
  dns.promises[name] = async (host) => refuse(`${name} ${String(host)}`);
}
