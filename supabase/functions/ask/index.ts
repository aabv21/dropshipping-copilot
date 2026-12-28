// The assistant. All of it is in _shared/assistant, where the tests can run it.
import { handle } from '../_shared/assistant/handle.ts';

/** The part of Deno it uses. The rest of the repository runs on Node. */
declare const Deno: { env: { get: (name: string) => string | undefined }; serve: (handler: (request: Request) => Promise<Response>) => void };

Deno.serve((request) => handle(request, (name) => Deno.env.get(name) ?? '', fetch));
