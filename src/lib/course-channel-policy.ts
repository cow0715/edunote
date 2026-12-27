// General course SMS stays paused. Attendance has a separate, explicit
// production-only gate for provider fallback on its approved templates.
export function courseSmsEnabled(): boolean {
  return false
}
