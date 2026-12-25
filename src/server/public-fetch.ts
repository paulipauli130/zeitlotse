import { lookup as dnsLookup } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

/**
 * Loads a file from an address entered by a user. Only public servers are reachable this way: the
 * server's own network, other containers and cloud metadata services must stay out of reach (SSRF).
 */
const blocked = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(network, prefix, "ipv4");
// Within the global IPv6 range: special purposes, documentation and tunnels that lead to IPv4 addresses.
for (const [network, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) blocked.addSubnet(network, prefix, "ipv6");
const globalIpv6 = new BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  return family === 6 && globalIpv6.check(address, "ipv6") && !blocked.check(address, "ipv6");
}

/** Accepts https and webcal addresses with a host name and the standard port. */
export function parsePublicUrl(text: string): URL | null {
  let url: URL;
  try { url = new URL(text.trim().replace(/^webcals?:\/\//i, "https://")); } catch { return null; }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" || url.port || url.username || url.password || isIP(host) || !host.includes(".")) return null;
  url.hash = "";
  return url;
}

/** The check happens on the resolved addresses that the connection uses, so DNS cannot change in between. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    const allowed = addresses.filter(({ address }) => isPublicAddress(address));
    if (!allowed.length || allowed.length !== addresses.length) return callback(new Error("ADDRESS_NOT_PUBLIC"), "", 0);
    if (options.all) return callback(null, allowed);
    callback(null, allowed[0].address, allowed[0].family);
  });
};

type Answer = { redirect: string } | { text: string };

function get(url: URL, maxBytes: number, signal: AbortSignal): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const call = request(url, { lookup: publicLookup, agent: false, signal, headers: { Accept: "text/calendar, text/plain;q=0.5", "User-Agent": "Zeitlotse" } }, (response) => {
      const status = response.statusCode ?? 0;
      const location = response.headers.location;
      if ([301, 302, 303, 307, 308].includes(status) && location) {
        response.destroy();
        return resolve({ redirect: location });
      }
      if (status !== 200) {
        response.destroy();
        return reject(new Error("HTTP_" + status));
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) return response.destroy(new Error("TOO_LARGE"));
        chunks.push(chunk);
      });
      response.on("end", () => resolve({ text: Buffer.concat(chunks).toString("utf8") }));
      response.on("error", reject);
    });
    call.on("error", reject);
    call.end();
  });
}

/** Sends data to an address supplied by a browser and returns the status. Redirects are not followed. */
export function postPublic(address: string, headers: Record<string, string | number>, body: Buffer, timeoutMs: number): Promise<number> {
  const url = parsePublicUrl(address);
  if (!url) return Promise.reject(new Error("ADDRESS_NOT_ALLOWED"));
  return new Promise((resolve, reject) => {
    const call = request(url, { method: "POST", lookup: publicLookup, agent: false, signal: AbortSignal.timeout(timeoutMs), headers }, (response) => {
      response.destroy();
      resolve(response.statusCode ?? 0);
    });
    call.on("error", reject);
    call.end(body);
  });
}

export async function fetchPublicText(address: string, maxBytes: number): Promise<string> {
  const signal = AbortSignal.timeout(15_000);
  let url = parsePublicUrl(address);
  for (let hop = 0; url && hop < 4; hop++) {
    const answer = await get(url, maxBytes, signal);
    if ("text" in answer) return answer.text;
    url = parsePublicUrl(new URL(answer.redirect, url).href);
  }
  throw new Error("ADDRESS_NOT_ALLOWED");
}
