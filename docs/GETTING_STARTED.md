# Getting Started with Crossview

Crossview is a modern dashboard for managing and monitoring Crossplane resources in Kubernetes. This guide will help you get started quickly.

## What is Crossview?

Crossview provides a visual interface for:
- **Managing Crossplane Resources** - View, search, and manage your infrastructure-as-code
- **Monitoring Health** - Dashboard with real-time health metrics
- **Resource Discovery** - Advanced search and filtering capabilities
- **Multi-Context Support** - Manage resources across multiple Kubernetes clusters

![Crossview Dashboard](../public/images/dashboard.png)

## Quick Start

### Option 1: Helm (Recommended)

The easiest way to deploy Crossview is using Helm:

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

See [Helm Deployment Guide](HELM_DEPLOYMENT.md) for detailed instructions.

### Option 2: Kubernetes Manifests

Deploy using standard Kubernetes manifests:

```bash
# Create namespace
kubectl create namespace crossview

# Create secrets (edit values first)
kubectl create secret generic crossview-secrets \
  --from-literal=db-password=your-password \
  --from-literal=session-secret=$(openssl rand -base64 32) \
  -n crossview

# Apply manifests
kubectl apply -f k8s/
```

See [Kubernetes Deployment Guide](KUBERNETES_DEPLOYMENT.md) for complete instructions.

### Option 3: Docker

Run Crossview using Docker:

```bash
docker run -p 3001:3001 \
  -e DB_HOST=host.docker.internal \
  -e DB_PORT=5432 \
  -e DB_NAME=crossview \
  -e DB_USER=postgres \
  -e DB_PASSWORD=your-password \
  -e SESSION_SECRET=$(openssl rand -base64 32) \
  -v ~/.kube/config:/app/.kube/config:ro \
  ghcr.io/crossplane-contrib/crossview:latest
```

> **Note:** PostgreSQL is only required when using `auth_mode: session` (the default). For local development without a database, copy `config/examples/config-none.yaml.example` to `config/config.yaml` — the backend will skip the database connection entirely.

## First Steps After Installation

1. **Access the Dashboard**
   - If using LoadBalancer: Check `kubectl get svc -n crossview` for EXTERNAL-IP
   - If using Ingress: Access via your configured domain
   - Default port: 3001

2. **Sign in**
   - For the Helm command above, use the username and generated password printed by the install step.
   - For other authentication modes, follow the registration or SSO setup for that mode.

3. **Connect to Kubernetes**
   - When running in-cluster: Automatically uses service account
   - When running locally: Ensure `~/.kube/config` is accessible

4. **Start Managing Resources**
   - Navigate to Dashboard to see overview
   - Use Search to find specific resources
   - Browse by resource type in the sidebar

## Next Steps

- [Configuration Guide](CONFIGURATION.md) - Learn how to configure Crossview
- [Features & Capabilities](FEATURES.md) - Explore what Crossview can do
- [SSO Setup](SSO_SETUP.md) - Configure Single Sign-On
- [Troubleshooting](TROUBLESHOOTING.md) - Common issues and solutions

