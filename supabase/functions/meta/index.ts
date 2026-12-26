// Reads what the ads of a person spent in Meta. All of it is in _shared/meta, where the tests can run it.
import { handleMeta } from '../_shared/meta/attend.ts';

/** The part of Deno it uses. The rest of the repository runs on Node. */
declare const Deno: { env: { get: (name: string) => string | undefined }; serve: (handler: (request: Request) => Promise<Response>) => void };

Deno.serve((request) => handleMeta(request, (name) => Deno.env.get(name) ?? '', fetch));
