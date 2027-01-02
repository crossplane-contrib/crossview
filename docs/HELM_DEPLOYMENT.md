# Helm Deployment Guide

Deploy Crossview using Helm for the easiest and most flexible installation.

## Prerequisites

- Kubernetes cluster (1.19+)
- Helm 3.0+
- kubectl configured

## Quick Install

### Option 1: Install from OCI Registry (Recommended)

The OCI reference ends with the chart name from `Chart.yaml` (`crossview`), so the full path is `crossview-chart/crossview` on GHCR—not a separate product rename.

```bash
set -e
ADMIN_PASSWORD="$(openssl rand -hex 24)"
DB_PASSWORD="$(openssl rand -hex 24)"
SESSION_SECRET="$(openssl rand -hex 32)"

helm install crossview oci://ghcr.io/crossplane-contrib/crossview-chart/crossview \
  --namespace crossview \
  --create-namespace \
  --set-string secrets.adminUsername=admin \
  --set-string secrets.adminPassword="$ADMIN_PASSWORD" \
  --set-string secrets.dbPassword="$DB_PASSWORD" \
  --set-string secrets.sessionSecret="$SESSION_SECRET"

printf '\nCrossview username: admin\nCrossview password: %s\n' "$ADMIN_PASSWORD"
```

### Option 2: Install from Helm Repository

```bash
set -e
ADMIN_PASSWORD="$(openssl rand -hex 24)"
DB_PASSWORD="$(openssl rand -hex 24)"
SESSION_SECRET="$(openssl rand -hex 32)"

helm repo add crossview https://crossplane-contrib.github.io/crossview
helm repo update

helm install crossview crossview/crossview \
  --namespace crossview \
  --create-namespace \
  --set-string secrets.adminUsername=admin \
  --set-string secrets.adminPassword="$ADMIN_PASSWORD" \
  --set-string secrets.dbPassword="$DB_PASSWORD" \
  --set-string secrets.sessionSecret="$SESSION_SECRET"

printf '\nCrossview username: admin\nCrossview password: %s\n' "$ADMIN_PASSWORD"
```

## Installation Options

### Basic Installation

```bash
set -e
ADMIN_PASSWORD="$(openssl rand -hex 24)"
DB_PASSWORD="$(openssl rand -hex 24)"
SESSION_SECRET="$(openssl rand -hex 32)"

helm install crossview crossview/crossview \
  --namespace crossview \
  --create-namespace \
  --set-string secrets.adminUsername=admin \
  --set-string secrets.adminPassword="$ADMIN_PASSWORD" \
  --set-string secrets.dbPassword="$DB_PASSWORD" \
  --set-string secrets.sessionSecret="$SESSION_SECRET"

printf '\nCrossview username: admin\nCrossview password: %s\n' "$ADMIN_PASSWORD"
```

### With Custom Image Tag

```bash
set -e
ADMIN_PASSWORD="$(openssl rand -hex 24)"
DB_PASSWORD="$(openssl rand -hex 24)"
SESSION_SECRET="$(openssl rand -hex 32)"

helm install crossview crossview/crossview \
  --namespace crossview \
  --create-namespace \
  --set image.tag=v1.5.0 \
  --set-string secrets.adminUsername=admin \
  --set-string secrets.adminPassword="$ADMIN_PASSWORD" \
  --set-string secrets.dbPassword="$DB_PASSWORD" \
  --set-string secrets.sessionSecret="$SESSION_SECRET"

printf '\nCrossview username: admin\nCrossview password: %s\n' "$ADMIN_PASSWORD"
```

### With Ingress

```bash
set -e
ADMIN_PASSWORD="$(openssl rand -hex 24)"
DB_PASSWORD="$(openssl rand -hex 24)"
SESSION_SECRET="$(openssl rand -hex 32)"

helm install crossview crossview/crossview \
  --namespace crossview \
  --create-namespace \
  --set ingress.enabled=true \
  --set ingress.hosts[0].host=crossview.example.com \
  --set-string secrets.adminUsername=admin \
  --set-string secrets.adminPassword="$ADMIN_PASSWORD" \
  --set-string secrets.dbPassword="$DB_PASSWORD" \
  --set-string secrets.sessionSecret="$SESSION_SECRET"

printf '\nCrossview username: admin\nCrossview password: %s\n' "$ADMIN_PASSWORD"
```

### With External Database

```bash
set -e
ADMIN_PASSWORD="$(openssl rand -hex 24)"
# Set this to the password configured for the external PostgreSQL user.
DB_PASSWORD="your-external-db-password"
SESSION_SECRET="$(openssl rand -hex 32)"

helm install crossview crossview/crossview \
  --namespace crossview \
  --create-namespace \
  --set database.enabled=false \
  --set config.database.host=your-db-host \
  --set config.database.port=5432 \
  --set-string secrets.adminUsername=admin \
  --set-string secrets.adminPassword="$ADMIN_PASSWORD" \
  --set-string secrets.dbPassword="$DB_PASSWORD" \
  --set-string secrets.sessionSecret="$SESSION_SECRET"

printf '\nCrossview username: admin\nCrossview password: %s\n' "$ADMIN_PASSWORD"
```

### With OIDC SSO only (no database)

Disable both the bundled database and application database access:

```yaml
database:
  enabled: false
config:
  database:
    enabled: false
  server:
    auth:
      mode: session
    cors:
      origin: https://crossview.example.com
  sso:
    oidc:
      enabled: true
      issuer: https://idp.example.com/realms/company
      clientId: crossview-client
      providerName: "Company SSO"
      providerIcon: "https://idp.example.com/sso-icon.svg"
```

Configure `secrets.sessionSecret` and `secrets.OIDCClientSecret` using existing
Secrets or your secret-management workflow. Password sign-in is hidden and
disabled in this mode. To allow local password login alongside SSO, enable
`config.database.enabled` and configure a bundled or external database.
`database.enabled` controls only deployment of bundled PostgreSQL.
See the [chart README](../helm/crossview/README.md) for a complete Secret example.

### SSO login-button branding (OIDC and SAML)

Both protocols accept optional branding in Helm values. Add the following to
your existing provider configuration:

```yaml
config:
  sso:
    oidc:
      providerName: "Company OIDC"
      providerIcon: "https://idp.example.com/oidc-icon.svg"
    saml:
      providerName: "Company SAML"
      providerIcon: "https://idp.example.com/saml-icon.svg"
```

Unset or blank names display "Sign in with OIDC" or "Sign in with SAML";
names are not inferred from issuer URLs. Without a configured icon, OIDC uses
the issuer origin's favicon when available, while SAML retains its default
icon. A failed SAML icon also falls back to the default. URLs must be reachable
by the user's browser.

The chart emits `OIDC_PROVIDER_NAME`, `OIDC_PROVIDER_ICON`,
`SAML_PROVIDER_NAME`, and `SAML_PROVIDER_ICON` in its ConfigMap.
When using `config.ref`, add the corresponding keys to your external ConfigMap.
Deployment references to these keys are optional, preserving compatibility
with existing ConfigMaps. Branding does not enable either provider or implement
SAML assertion validation. See the [SSO setup guide](SSO_SETUP.md).

### With header auth (no database)

When Crossview is behind an authenticating proxy (OAuth2 Proxy, Ingress with auth) that sets the user in a header, use header auth and disable the database:

```bash
helm install crossview crossview/crossview \
  --namespace crossview \
  --create-namespace \
  --set config.server.auth.mode=header \
  --set config.server.auth.header.trustedHeader=X-Auth-User \
  --set database.enabled=false
```

No database or session secret is required. The proxy must set the configured header on every request.

### High Availability

```bash
set -e
ADMIN_PASSWORD="$(openssl rand -hex 24)"
DB_PASSWORD="$(openssl rand -hex 24)"
SESSION_SECRET="$(openssl rand -hex 32)"

helm install crossview crossview/crossview \
  --namespace crossview \
  --create-namespace \
  --set app.replicas=3 \
  --set-string secrets.adminUsername=admin \
  --set-string secrets.adminPassword="$ADMIN_PASSWORD" \
  --set-string secrets.dbPassword="$DB_PASSWORD" \
  --set-string secrets.sessionSecret="$SESSION_SECRET"

printf '\nCrossview username: admin\nCrossview password: %s\n' "$ADMIN_PASSWORD"
```

## Configuration Values

### Required Values

- For **session** auth (default): set `secrets.adminPassword`, `secrets.dbPassword`, and `secrets.sessionSecret` to unique values. The quick-install examples generate these locally; do not rely on the chart's development defaults.
- For **header** or **none** auth: set `config.server.auth.mode` to `header` or `none`; you can set `database.enabled: false` and omit secrets

### Common Values

| Parameter | Description | Default |
|-----------|-------------|---------|
| `image.repository` | Docker image repository | `ghcr.io/crossplane-contrib/crossview` |
| `image.tag` | Docker image tag | `latest` |
| `app.replicas` | Number of replicas | `3` |
| `service.type` | Service type | `LoadBalancer` |
| `ingress.enabled` | Enable Ingress | `false` |
| `database.enabled` | Enable PostgreSQL | `true` |
| `database.persistence.size` | Database storage size | `10Gi` |

### Using Values File

Create `my-values.yaml`:

```yaml
image:
  tag: v1.5.0

app:
  replicas: 3

ingress:
  enabled: true
  hosts:
    - host: crossview.example.com
      paths:
        - path: /
          pathType: Prefix

secrets:
  adminUsername: admin
  adminPassword: replace-with-a-unique-password
  dbPassword: replace-with-a-unique-password
  sessionSecret: replace-with-a-random-secret
```

Install with values file:

```bash
helm install crossview crossview/crossview \
  --namespace crossview \
  --create-namespace \
  -f my-values.yaml
```

## Post-Installation

### Verify Installation

```bash
# Check pods
kubectl get pods -n crossview

# Check services
kubectl get svc -n crossview

# Check ingress (if enabled)
kubectl get ingress -n crossview
```

### Access the Dashboard

**LoadBalancer:**
```bash
kubectl get svc crossview-service -n crossview
# Use EXTERNAL-IP
```

**Ingress:**
- Access via configured hostname
- Ensure DNS points to your ingress controller

**Port Forward (for testing):**
```bash
kubectl port-forward -n crossview svc/crossview-service 3001:80
# Access at http://localhost:3001
```

## Upgrading

### Upgrade to New Version

```bash
# Update repository
helm repo update

# Upgrade from Helm repository
helm upgrade crossview crossview/crossview \
  --namespace crossview \
  --set image.tag=v1.6.0 \
  --set secrets.dbPassword=your-password \
  --set secrets.sessionSecret=your-session-secret
```

Or upgrade from OCI registry:

```bash
# Upgrade from OCI registry (no repo update needed)
helm upgrade crossview oci://ghcr.io/crossplane-contrib/crossview-chart/crossview \
  --version v1.6.0 \
  --namespace crossview \
  --set image.tag=v1.6.0 \
  --set secrets.dbPassword=your-password \
  --set secrets.sessionSecret=your-session-secret
```

### View Upgrade History

```bash
helm history crossview -n crossview
```

### Rollback

```bash
# Rollback to previous version
helm rollback crossview -n crossview

# Rollback to specific revision
helm rollback crossview 2 -n crossview
```

## Uninstalling

```bash
helm uninstall crossview -n crossview
```

**Note:** This removes the application but keeps the database PVC. To remove everything:

```bash
# Uninstall
helm uninstall crossview -n crossview

# Delete PVC (if you want to remove data)
kubectl delete pvc crossview-postgres-pvc -n crossview

# Delete namespace
kubectl delete namespace crossview
```

## Troubleshooting

### Pods Not Starting

```bash
# Check pod status
kubectl describe pod -n crossview -l app=crossview

# Check logs
kubectl logs -n crossview -l app=crossview
```

### Database Connection Issues

```bash
# Check database pod
kubectl get pods -n crossview -l app=crossview-postgres

# Check database logs
kubectl logs -n crossview -l app=crossview-postgres

# Verify ConfigMap
kubectl get configmap -n crossview crossview-config -o yaml
```

### Service Not Accessible

```bash
# Check service
kubectl get svc -n crossview

# Check endpoints
kubectl get endpoints -n crossview

# Test connectivity
kubectl run -it --rm debug --image=busybox --restart=Never -- wget -O- http://crossview-service:80
```

For more help, see [Troubleshooting Guide](TROUBLESHOOTING.md).

## Advanced Configuration

See the [Helm Chart README](../helm/crossview/README.md) for complete configuration options.
