terraform {
  required_version = ">= 1.9"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  backend "s3" {
    bucket         = "citizen-report-terraform-state"
    key            = "staging/terraform.tfstate"
    region         = "ap-northeast-1"
    dynamodb_table = "citizen-report-terraform-locks"
    encrypt        = true
  }
}

provider "aws" {
  region = var.aws_region
  default_tags {
    tags = {
      Project     = "citizen-report"
      Environment = "staging"
      ManagedBy   = "terraform"
    }
  }
}

module "network" {
  source = "../../modules/network"
  name   = var.name_prefix
  cidr   = var.vpc_cidr
  azs    = var.availability_zones
}

module "rds" {
  source         = "../../modules/rds"
  name           = "${var.name_prefix}-db"
  vpc_id         = module.network.vpc_id
  subnet_ids     = module.network.private_subnet_ids
  instance_class = var.rds_instance_class
  multi_az       = false
}

module "eks" {
  source              = "../../modules/eks"
  name                = "${var.name_prefix}-eks"
  vpc_id              = module.network.vpc_id
  subnet_ids          = module.network.private_subnet_ids
  desired_size        = var.eks_desired_nodes
  min_size            = 1
  max_size            = var.eks_max_nodes
  node_instance_types = var.eks_instance_types
}

module "alb" {
  source     = "../../modules/alb"
  name       = "${var.name_prefix}-alb"
  vpc_id     = module.network.vpc_id
  subnet_ids = module.network.public_subnet_ids
}

module "waf" {
  source  = "../../modules/waf"
  name    = "${var.name_prefix}-waf"
  alb_arn = module.alb.alb_arn
}

output "alb_dns_name" {
  value       = module.alb.alb_dns_name
  description = "Point api-staging.yourdomain.com CNAME here (or use Global Accelerator)"
}

output "rds_endpoint" {
  value     = module.rds.endpoint
  sensitive = true
}

output "eks_cluster_name" {
  value = module.eks.cluster_name
}
