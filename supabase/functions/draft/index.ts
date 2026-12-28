// The assistant, writing ads. All of it is in _shared/campaign and _shared/assistant, where the tests can run it.
import { handleDraft } from '../_shared/campaign/draft.ts';

/** The part of Deno it uses. The rest of the repository runs on Node. */
declare const Deno: { env: { get: (name: string) => string | undefined }; serve: (handler: (request: Request) => Promise<Response>) => void };

Deno.serve((request) => handleDraft(request, (name) => Deno.env.get(name) ?? '', fetch));
