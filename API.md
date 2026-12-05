# Backend plan

The pages only talk to the server through `js/api.js`. Today it is a localStorage mock.
To go live, rewrite each function body to call `fetch()` against the endpoints below.
`js/site.js` and the HTML should not need to change.

| `js/api.js` function | Endpoint | Notes |
|---|---|---|
| `auth.signUp` | `POST /api/auth/signup` | Hash passwords on the server (argon2 or bcrypt). Never store them in plain text. |
| `auth.signIn` | `POST /api/auth/signin` | Set an HttpOnly, Secure, SameSite cookie. Rate-limit attempts. |
| `auth.signOut` | `POST /api/auth/signout` | Clear the cookie. |
| `auth.user` | `GET /api/me` | Cache the result on the page, since `js/site.js` calls this synchronously today. |
| `posts.listCreated` | `GET /api/posts?sort=trending\|newest\|oldest` | The Forums pages can become a single page that reads `?sort=`. |
| `posts.get` | `GET /api/posts/:id` | Include replies, or add `GET /api/posts/:id/replies`. |
| `posts.create` | `POST /api/posts` | Anonymous posting is allowed (author is null). Rate-limit by IP and add a CAPTCHA to stop spam. Validate on the server too. |
| `posts.reply` | `POST /api/posts/:id/replies` | Anonymous replies are allowed (author is null), with the same rate limiting. |
| `videos.listCreated` | `GET /api/videos` | |
| `videos.create` | `POST /api/videos` | Prefer signed uploads straight to object storage (S3 or R2). Check type and size on the server. |
| `posts.feed` | `GET /api/posts?sort=hot\|new\|top&category=&q=` | Rank and filter on the server. Return score, the caller's vote and the comment count. |
| `posts.vote` | `POST /api/posts/:id/vote` | Body `{dir: 1, -1 or 0}` sets the caller's vote (0 clears it), so repeating it is harmless. Enforce one vote per user per post with a unique (user, post) constraint. |
| `account.overview` | `GET /api/me/overview` | Profile and history. Sign-in required, and it must only ever return the caller's own data. |
| `products.create` | `POST /api/products` | Sign-in required: anonymous users can't list games. Validate everything on the server. |
| `reports.create` | `POST /api/reports` | Anyone may report, including anonymous visitors. One report per reporter per item, and rate-limited. Save a snapshot of the content plus its author and private anonymous ID, so moderators can act even if it is deleted. |
| `products.list`, `products.get` | `GET /api/products`, `GET /api/products/:id` | Listings. Later add create/edit/sold for sellers. |
| `products.inquire` | `POST /api/products/:id/inquiries` | Sign-in required. Deliver to the seller by email or an inbox page. |

Suggested tables: `users`, `posts`, `replies`, `videos`, `votes`, `products`, `inquiries` (author, title, description, storage key, created).

Shortcut: a hosted backend such as Supabase or Firebase gives you auth, a database and file storage
without writing server code. Only `js/api.js` would need to change.

Always escape user content when rendering (the pages use `textContent`), and require HTTPS.

## Anonymous IDs and moderation

Anyone may post and comment without an account, so every anonymous post and comment needs something moderators can act on.

**In the mock (`js/api.js`):** a random 16-character ID is created in the visitor's browser the first time they post anonymously. It is stored with each post and comment and is never returned to the pages. Other visitors only see a short tag such as `Anonymous #A1B2C3`, which is different in every thread (so people can tell anonymous posters apart in a thread, but cannot follow one person around the site). A poster who replies in their own thread is marked `(OP)`. Anonymous posting is limited to one post or comment per 30 seconds per ID. Clearing browser data gives a new ID, so this is a placeholder only.

**On a real server:**
- Issue an anonymous ID in an HttpOnly, Secure cookie, and also store a salted hash of the visitor's IP address with every anonymous post and comment. The cookie alone is easy to reset, and the IP hash catches repeat offenders. Neither is shown to other users.
- Derive the public per-thread tag on the server, for example `HMAC(secret, anonId + threadId)`, and never send the raw ID or IP hash to the browser.
- Rate-limit by IP and ID, and add a CAPTCHA (or a similar challenge) to anonymous posting.
- Moderator tools to build: a moderator inbox for the reports the report button creates (`GET /api/admin/reports?status=open`, `POST /api/admin/reports/:id/resolve`), a moderator-only lookup of everything posted under an ID or IP hash (`GET /api/admin/anon/:id`), and bans and bulk deletion (`POST /api/admin/bans`). Restrict these to a moderator role and keep an audit log.
- IP addresses count as personal data in many places (for example under GDPR). Hash them with a secret salt, delete them after a fixed period, and describe this in a privacy policy. I'm not a lawyer, so check the rules that apply to you.
