# Security Policy

## Reporting a vulnerability

Email security issues to support@esvyra.com. Do not open public issues for vulnerabilities.

## Security measures

- Supabase JWT verified on every API request
- Role-based access control (CEO, Co-CEO, Manager, Mentor, Member)
- Security headers (CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy)
- CSRF origin checks on state-changing requests
- Signed, expiring links for media
- RLS enabled on all custom database tables
- No secrets in client bundle

## Supported versions

Only the latest `main` branch is supported.