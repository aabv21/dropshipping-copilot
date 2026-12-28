// The assistant, saying what is in a photo. All of it is in _shared/photo and _shared/assistant, where the tests can run it.
import { handlePhoto } from '../_shared/photo/identify.ts';

/** The part of Deno it uses. The rest of the repository runs on Node. */
declare const Deno: { env: { get: (name: string) => string | undefined }; serve: (handler: (request: Request) => Promise<Response>) => void };

Deno.serve((request) => handlePhoto(request, (name) => Deno.env.get(name) ?? '', fetch));
