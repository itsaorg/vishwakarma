// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { CliError } from "../cli/cli-error.js";

const MAX_REDIRECTS = 5;

/** Checks one address: HTTPS only, and only a listed host when there is a list. */
function assertAllowed(url: URL, hosts: readonly string[] | undefined): void {
  if (url.protocol !== "https:") {
    throw new CliError(`Refused ${url.origin}: only https downloads are allowed.`);
  }
  if (hosts && (!hosts.includes(url.hostname) || url.port !== "")) {
    throw new CliError(`Refused ${url.host}: it is not one of the vendor's own domains.`);
  }
}

/** Fetches over HTTPS and checks every redirect before following it. */
export async function fetchHttps(
  address: string,
  fetcher: typeof fetch,
  hosts?: readonly string[],
): Promise<Response> {
  let url = new URL(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    assertAllowed(url, hosts);
    const response = await fetcher(url, { redirect: "manual" });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      url = new URL(location, url);
      continue;
    }
    if (!response.ok) {
      throw new CliError(`${url.host} answered ${String(response.status)} for ${url.pathname}.`);
    }
    return response;
  }
  throw new CliError(`${address} redirects too many times.`);
}
