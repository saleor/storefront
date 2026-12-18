import "server-only";

import { io } from "next/cache";
import type { Client } from "typesense";
import { saleorSearchClient } from "./index";

/**
 * The engine client for a server render. The client reads `Date.now()` on every request, so
 * outside a cache this keeps the search out of the prerender (a no-op inside `"use cache"`).
 */
export async function saleorSearchServerClient(searchHost: string): Promise<Client> {
	await io();
	return saleorSearchClient(searchHost);
}
