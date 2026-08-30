variable "aws_region" {
  type    = string
  default = "ap-northeast-1"
}

variable "name_prefix" {
  type    = string
  default = "citizen-report-staging"
}

variable "vpc_cidr" {
  type    = string
  default = "10.10.0.0/16"
}

variable "availability_zones" {
  type    = list(string)
  default = ["ap-northeast-1a", "ap-northeast-1c"]
}

variable "rds_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "eks_desired_nodes" {
  type    = number
  default = 1
}

variable "eks_max_nodes" {
  type    = number
  default = 2
}

variable "eks_instance_types" {
  type    = list(string)
  default = ["t3.small"]
}
