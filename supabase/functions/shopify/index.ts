// Listens to the notices of the shops, at /shopify/<address>. All of it is in _shared/shop, where the tests can run it.
import { handleNotice } from '../_shared/shop/attend.ts';

/** The part of Deno it uses. The rest of the repository runs on Node. */
declare const Deno: { env: { get: (name: string) => string | undefined }; serve: (handler: (request: Request) => Promise<Response>) => void };

Deno.serve((request) => handleNotice(request, (name) => Deno.env.get(name) ?? '', fetch));
