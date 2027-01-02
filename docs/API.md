# Crossview API Reference

Crossview exposes its HTTP API under `/api`. Use the same host and port as the
Crossview dashboard. Responses use JSON unless an endpoint starts an
authentication redirect or upgrades to a WebSocket.

## Authentication

Most Kubernetes endpoints require authentication. The configured `AUTH_MODE`
determines how the request is authenticated:

- `session` (default): sign in with `/api/auth/login` or SSO. The server stores
  a session cookie; browser clients making cross-origin requests must include
  credentials.
- `header`: send the trusted username header configured by the administrator
  (for example, `X-Auth-User`). Do not let untrusted clients set this header.
- `none`: authentication is disabled and the API uses the configured
  unauthenticated access behavior.

The user-management endpoints additionally require an administrator. Routes
that do not list an authentication requirement below are not protected by a
route-level authentication middleware.

Most errors are JSON objects with an `error` string, for example:

```json
{"error":"Unauthorized"}
```

## Health and configuration

| Method | Path | Authentication | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Liveness response. |
| `GET` | `/api/kubernetes/status` | Public | Kubernetes service status response. |
| `GET` | `/api/config/database` | Public | Database connection settings exposed to the client (does not include the password). |
| `GET` | `/api/config/context-aliases` | Public | Configured context alias-to-name mapping. |

`GET /api/health` and `GET /api/kubernetes/status` return:

```json
{"status":"ok"}
```

`GET /api/config/database` returns `host`, `port`, `database`, and `username`.
`GET /api/config/context-aliases` returns a JSON object such as:

```json
{"local":"minikube"}
```

## Authentication and SSO

| Method | Path | Authentication | Description |
| --- | --- | --- | --- |
| `GET` | `/api/auth/check` | Public | Reports the current authentication state and configured auth mode. |
| `POST` | `/api/auth/login` | Public | Creates a password-authenticated session. |
| `POST` | `/api/auth/logout` | Public | Clears the current session if present. |
| `POST` | `/api/auth/register` | Public | Creates the first administrator account when password auth and a database are enabled. |
| `GET` | `/api/auth/sso/status` | Public | Reports enabled SSO providers and their public display settings. |
| `GET` | `/api/auth/oidc` | Public | Starts OIDC login and redirects to the identity provider. |
| `GET` | `/api/auth/oidc/callback` | Public | OIDC identity-provider callback. |
| `GET` | `/api/auth/saml` | Public | Starts SAML login and redirects to the identity provider. |
| `POST` | `/api/auth/saml/callback` | Public | SAML assertion consumer endpoint (`application/x-www-form-urlencoded`). |

### Check authentication

`GET /api/auth/check` returns fields describing auth mode, database
availability, whether users/admins exist, and whether the current request is
authenticated. When authenticated, it also includes a `user` object with `id`,
`username`, `email`, and `role`.

### Password login

`POST /api/auth/login` accepts:

```json
{"username":"admin","password":"your-password"}
```

On success it returns the user object and sets the session cookie. It returns
`401` for invalid credentials and `403` when password login is unavailable
(for example, when no database is configured).

`POST /api/auth/logout` returns `{"success":true}` after clearing the session.

### First administrator registration

`POST /api/auth/register` accepts `username`, `email`, and `password`. It is
available only when a database is enabled and no users have been created. The
first registered user receives the `admin` role and is signed in.

### Single sign-on

Open `/api/auth/oidc` or `/api/auth/saml` in the browser to begin the
corresponding redirect-based login flow. The identity provider returns to the
matching callback endpoint. Applications should use `/api/auth/sso/status` to
discover whether a provider is enabled and which provider label/icon to show.

## Kubernetes contexts

| Method | Path | Authentication | Description |
| --- | --- | --- | --- |
| `GET` | `/api/kubernetes/context` | Required | Returns the currently selected context. |
| `POST`, `PUT` | `/api/kubernetes/context` | Required | Selects the current context. |
| `GET` | `/api/kubernetes/contexts` | Required | Lists available contexts. |
| `GET` | `/api/kubernetes/connection` | Required | Checks connectivity to a context. |
| `POST` | `/api/kubernetes/kubeconfig` | Required | Adds contexts from a kubeconfig document. |
| `GET` | `/api/contexts` | Required | Alias for listing contexts. |
| `GET` | `/api/contexts/current` | Required | Alias for the current context. |
| `POST` | `/api/contexts/current` | Required | Alias for selecting the current context. |
| `POST` | `/api/contexts/add` | Required | Alias for adding contexts from kubeconfig. |
| `DELETE` | `/api/contexts` | Required | Removes a context. |

The context selection endpoints accept `{"context":"minikube"}` and return the
selected context. They also accept `context` as a query parameter for
compatibility. Context-list endpoints return an array of context names; the
current-context endpoint returns `{"context":"minikube"}`.

`GET /api/kubernetes/connection` accepts an optional `context` query parameter.
If omitted, Crossview checks the current context. It returns:

```json
{"connected":true,"context":"minikube"}
```

`POST /api/kubernetes/kubeconfig` and `POST /api/contexts/add` accept
`{"kubeConfig":"<kubeconfig YAML>"}` and return `success`, `addedContexts`,
and a message. Treat kubeconfig contents as credentials.

`DELETE /api/contexts` accepts `{"context":"minikube"}`.

## Kubernetes resources

| Method | Path | Authentication | Description |
| --- | --- | --- | --- |
| `GET` | `/api/resources` | Required | Lists resources of a Kubernetes API version and kind. |
| `GET` | `/api/resource` | Required | Gets one resource by name. |
| `GET` | `/api/events` | Required | Lists events for a resource. |
| `GET` | `/api/managed` | Required | Lists Crossplane managed resources. |
| `GET` | `/api/graph` | Required | Builds the Crossplane resource dependency graph. |
| `GET` | `/api/watch` | Required | Opens a WebSocket for resource updates. |

### List resources

`GET /api/resources` requires `apiVersion` and `kind`. Optional query
parameters:

| Parameter | Description |
| --- | --- |
| `namespace` | Limit results to a namespace; omit for all namespaces. |
| `context` | Kubernetes context; omit to use the service's current context. |
| `plural` | Kubernetes resource plural when it cannot be inferred. |
| `limit` | Kubernetes list page size. |
| `continue` | Continue token returned by the previous page. |

The response contains `items`, `continueToken`, and `remainingItemCount`.
An unavailable resource kind returns an empty list rather than an error.

### Get one resource

`GET /api/resource` requires `apiVersion`, `kind`, and `name`. It accepts the
optional `namespace`, `context`, and `plural` query parameters. A missing
resource returns `404`.

### Events

`GET /api/events` requires `kind` and `name`; `namespace` and `context` are
optional. The response is an array of Kubernetes event objects. If the event
query fails, this endpoint currently returns an empty array with status `200`.

### Managed resources

`GET /api/managed` accepts:

| Parameter | Description |
| --- | --- |
| `context` | Kubernetes context. |
| `refresh` | Set to `true` to request a fresh managed-resource list. |
| `kind` | Filter by resource kind. |
| `search` | Filter by the managed-resource search text. |
| `limit` | Page size; values above `2000` are capped at `2000`. |
| `continue` | Continue token for the next page. |

The response includes `items`, `totalCount`, `continueToken`, and `fromCache`.

### Dependency graph

`GET /api/graph` accepts an optional `context` parameter and
`includeManaged=false`. If `context` is omitted, the currently selected
context is used. Setting `includeManaged=false` skips fetching managed
resources, which can make graph loading faster while leaving composed-resource
health unknown.

The response contains `nodes`, `edges`, and `warnings`. Nodes include an `id`,
`type`, `apiVersion`, `kind`, and `name`, with optional namespace/readiness
fields. Edges include `source`, `target`, and `type`. Warnings identify data
that could not be loaded or is incomplete.

### Resource watch WebSocket

Connect to `/api/watch`, optionally with `?context=<context-name>`. Use
`wss://` when the dashboard is served over HTTPS. Send JSON messages to
subscribe or unsubscribe:

```json
{
  "type":"subscribe",
  "resource":{
    "apiVersion":"apiextensions.crossplane.io/v1",
    "kind":"Composition",
    "name":"example",
    "namespace":"",
    "plural":"compositions"
  }
}
```

To subscribe to multiple resources, send `{"type":"subscribe","resources":[...]}`
with the same resource fields. Send
`{"type":"unsubscribe","resource":{...}}` to remove a single subscription, or
`{"type":"setContext","context":"minikube"}` to change the context.

Server messages have a `type` of `updated`, `deleted`, or `error`. `updated`
and `deleted` messages include a `resource`; `error` messages include an
`error` string.

## User administration

All user endpoints require an administrator.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/users` | Lists users. |
| `POST` | `/api/users` | Creates a user. |
| `PUT` | `/api/users/:id` | Updates a user's supplied fields. |

`POST /api/users` accepts `username`, `email`, and `password`, plus an optional
`role` (`admin` or `user`; defaults to `user`). `PUT /api/users/:id` accepts
any subset of `username`, `email`, `password`, and `role`. User responses
include the ID, username, email, role, and creation/update timestamps; password
hashes are not returned.
