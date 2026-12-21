// @ts-expect-error The Deno runtime needs the explicit TypeScript extension.
import { devUnlinkHandler } from './handler.ts'

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (request: Request) => Promise<Response>): void }
declare const EdgeRuntime: { waitUntil(task: Promise<void>): void }

// Only the comparison digest is injected for this development deployment.
// A checkout without configuration fails closed. Never embed the actual admin key.
Deno.serve(devUnlinkHandler({
  url: Deno.env.get('SUPABASE_URL'),
  serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  keyDigest: Deno.env.get('COURSE_KAKAO_ADMIN_KEY_SHA256') ?? '__DEV_KEY_DIGEST__',
  waitUntil: task => EdgeRuntime.waitUntil(task),
}))
