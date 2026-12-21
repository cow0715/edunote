// One policy for course signup, verification and notification delivery.
// No environment variable can turn SMS back on while the policy is paused.
export function courseSmsEnabled(): boolean {
  return false
}
