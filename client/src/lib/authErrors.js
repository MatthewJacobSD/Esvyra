// Turns Supabase Auth errors into messages a person can act on.
const BY_CODE = {
  invalid_credentials: "That email and password don't match. Check them and try again.",
  email_not_confirmed: "Please confirm your email first. We can send the link again.",
  user_already_exists: "An account with this email already exists. Try logging in instead.",
  email_exists: "An account with this email already exists. Try logging in instead.",
  weak_password: "That password is too weak. Use at least 8 characters with a mix of letters and numbers.",
  same_password: "Your new password must be different from the old one.",
  over_email_send_rate_limit: "Too many emails sent. Please wait a minute and try again.",
  over_request_rate_limit: "Too many attempts. Please wait a minute and try again.",
  email_address_invalid: "That email address doesn't look right.",
  signup_disabled: "New sign-ups are turned off right now.",
  provider_disabled: "Google sign-in isn't turned on yet. Use email for now.",
  otp_expired: "That link has expired. Request a new one.",
  bad_oauth_state: "Google sign-in was interrupted. Please try again.",
  flow_state_expired: "Sign-in took too long. Please try again.",
};

export function friendlyAuthError(err) {
  if (!err) return "";
  if (err.code && BY_CODE[err.code]) return BY_CODE[err.code];
  const msg = String(err.message ?? err);
  if (/provider is not enabled|unsupported provider/i.test(msg)) return BY_CODE.provider_disabled;
  if (/failed to fetch|network/i.test(msg)) return "Can't reach the sign-in service. Check your connection and try again.";
  if (/access_denied/i.test(msg)) return "Google sign-in was cancelled.";
  return msg;
}

// Errors Supabase puts in the URL after a redirect (Google or email links).
export function readRedirectError() {
  const params = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const code = params.get("error_code") ?? hash.get("error_code");
  const description = params.get("error_description") ?? hash.get("error_description");
  const error = params.get("error") ?? hash.get("error");
  if (!code && !description && !error) return null;
  return friendlyAuthError({ code, message: description ?? error });
}
