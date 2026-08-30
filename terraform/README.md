# Terraform — AWS infrastructure for Citizen Report

Provisions **staging** and **production** in separate AWS accounts or the same
account with isolated VPCs. State is stored per-environment in S3 (configure
before first `terraform apply`).

## Architecture

```
Internet
   │
   ▼
┌─────────────┐     ┌─────────────┐
│  WAF v2     │────▶│  ALB        │  (stable DNS; optional Global Accelerator for static anycast IP)
└─────────────┘     └──────┬──────┘
                           │
              ┌────────────┴────────────┐
              ▼                         ▼
     ┌─────────────────┐       ┌─────────────────┐
     │ EKS (service +  │       │ RDS PostgreSQL  │
     │  web pods)      │◀─────▶│ (private subnet)│
     └─────────────────┘       └─────────────────┘
```

| Component | Purpose |
|-----------|---------|
| **VPC** | Public subnets (ALB) + private subnets (EKS nodes, RDS) |
| **EKS** | Runs `service` (mobile API) and `server` containers; HPA scales pods |
| **RDS** | Postgres for mobile API persistence (`reports` table) |
| **WAF** | Rate limiting, geo rules, managed rule sets on ALB |
| **ALB** | HTTPS termination, routes `/api/v1/*` → service, `/api/*` → web server |
| **ECR** | Container images built by GitHub Actions |
| **Secrets Manager** | `API_TOKENS`, DB credentials |

### Static / stable endpoint

ALB hostnames change only when you recreate the load balancer. For a **fixed IP**
or anycast entry point, attach **AWS Global Accelerator** in front of the ALB
(two static anycast IPs). Route 53 alias records give a stable DNS name either way.

## Prerequisites

1. AWS account + IAM user/role with admin (or scoped policy below).
2. [Terraform](https://developer.hashicorp.com/terraform/install) ≥ 1.9.
3. S3 bucket + DynamoDB table for remote state (one per env or shared with key prefix).
4. `aws configure` or environment variables (`AWS_ACCESS_KEY_ID`, etc.).

## Bootstrap remote state (once)

```bash
aws s3 mb s3://citizen-report-terraform-state --region ap-northeast-1
aws dynamodb create-table \
  --table-name citizen-report-terraform-locks \
  --attribute-definitions AttributeName=LockID,AttributeType=S \
  --key-schema AttributeName=LockID,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST \
  --region ap-northeast-1
```

## Deploy staging

```bash
cd terraform/environments/staging
cp terraform.tfvars.example terraform.tfvars   # edit values
terraform init
terraform plan
terraform apply
```

## Deploy production

Same flow under `terraform/environments/production`. Use a separate VPC CIDR,
larger RDS instance, and stricter WAF rules.

## CI/CD wiring

| Trigger | Target |
|---------|--------|
| Merge to `main` | Build images → push ECR → deploy **staging** EKS |
| Git tag `v*.*.*` | Build images → push ECR → deploy **production** EKS |

GitHub Actions workflows live in `.github/workflows/`. Set these repository
secrets: `AWS_ROLE_ARN`, `AWS_REGION`, `ECR_REGISTRY`.

## Mobile apps (not Terraform)

Mobile binaries are **not** deployed to AWS. See `docs/REQUIREMENTS.md` § Phase 5
for EAS Build, TestFlight, and Play Store release. Point each build profile at
the staging or production API URL via EAS secrets.

## Cost notes

- Staging: single-AZ RDS `db.t4g.micro`, EKS 1× `t3.small` node — ~$80–120/mo.
- Production: multi-AZ RDS, 2+ nodes, WAF — scale with traffic.
- Tear down staging when idle: `terraform destroy` in the staging env.
